import "server-only";
import { after, NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodTypeAny, type infer as zInfer } from "zod";
import { ProviderError } from "@radar/core";
import { UnsupportedChainError } from "@radar/chains";
import { AccountError, AiUnavailableError, BillingError, ChannelInputError, DeliveryError, EmailDeliveryError, resolveNetwork, setInlineRunner, type Feature, can } from "@radar/dna/server";
import type { NetworkContext } from "@radar/dna";
import { rateLimit } from "./ratelimit";
import { log } from "./log";
import { getWorkspace, type WorkspaceCtx } from "./workspace";

// Inline analyses run after the response through after(), which keeps a
// serverless function alive until the job ends (up to the route's maxDuration).
setInlineRunner((task) => after(task));
import { ensureQueue } from "./queue";

export type ApiBody<T> = { ok: true; data: T; meta?: Record<string, unknown> } | { ok: false; error: { code: string; message: string; details?: unknown } };

const json = <T>(body: ApiBody<T>, init?: ResponseInit) =>
  new NextResponse(JSON.stringify(body, (_k, v) => (typeof v === "bigint" ? v.toString() : v)), { ...init, headers: { "content-type": "application/json", "cache-control": "no-store", ...(init?.headers ?? {}) } });

export const ok = <T>(data: T, meta?: Record<string, unknown>) => json<T>({ ok: true, data, meta });
export const fail = (status: number, code: string, message: string, details?: unknown) => json({ ok: false, error: { code, message, details } }, { status });

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

const PROVIDER_STATUS: Record<string, number> = { UNSUPPORTED: 400, PROVIDER_NOT_CONFIGURED: 503, RATE_LIMITED: 503, TIMEOUT: 504, RPC_UNAVAILABLE: 502, PROVIDER_ERROR: 502 };

type Ctx<P> = { req: NextRequest; params: P; ws: WorkspaceCtx };

/** Client IP as seen by the platform proxy (first x-forwarded-for hop). */
export const clientIp = (req: NextRequest) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";

/** Route wrapper: per-IP rate limit, same-origin check on writes, workspace, typed error mapping, logs. */
export function route<P = Record<string, string>>(opts: { rpm?: number }, fn: (ctx: Ctx<P>) => Promise<Response>) {
  return async (req: NextRequest, ctx: { params: Promise<P> }) => {
    const started = Date.now();
    const ip = clientIp(req);
    const path = req.nextUrl.pathname;
    try {
      ensureQueue();
      // One bucket per client, route family, method and limit: strict write limits are not consumed by reads.
      const rl = await rateLimit(`dna:${ip}:${req.method}:${opts.rpm ?? 120}:${path.split("/").slice(0, 3).join("/")}`, opts.rpm ?? 120, 60_000);
      if (!rl.allowed) return fail(429, "RATE_LIMITED", `Too many requests. Retry in ${Math.ceil(rl.resetMs / 1000)}s.`);
      if (req.method !== "GET") {
        const origin = req.headers.get("origin");
        if (origin && origin !== req.nextUrl.origin && origin !== appOrigin()) return fail(403, "BAD_ORIGIN", "Cross-origin request rejected");
      }
      const ws = await getWorkspace(true);
      const res = await fn({ req, params: await ctx.params, ws: ws! });
      log.info({ path, method: req.method, status: res.status, ms: Date.now() - started }, "api");
      return res;
    } catch (e) {
      if (e instanceof ZodError) return fail(400, "INVALID_INPUT", e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; "));
      if (e instanceof HttpError) return fail(e.status, e.code, e.message, e.details);
      if (e instanceof AccountError) return fail(e.status, e.code, e.message);
      if (e instanceof EmailDeliveryError) {
        log.error({ path, status: e.status, err: e.message }, "email delivery failed");
        return fail(502, "EMAIL_FAILED", "The sign-in email could not be sent. Try again later.");
      }
      if (e instanceof UnsupportedChainError) return fail(400, "UNSUPPORTED_NETWORK", e.message);
      if (e instanceof BillingError) {
        if (e.status >= 500) log.warn({ path, code: e.code, msg: e.message }, "billing provider error");
        return fail(e.status, `BILLING_${e.code}`, e.status >= 500 ? "The billing provider could not be reached. Try again shortly." : e.message);
      }
      if (e instanceof ChannelInputError) return fail(e.status, e.code, e.message);
      if (e instanceof DeliveryError) return fail(502, "DELIVERY_FAILED", e.message);
      if (e instanceof AiUnavailableError) return fail(e.code === "NOT_CONFIGURED" ? 503 : 502, `AI_${e.code}`, e.message);
      if (e instanceof ProviderError) {
        log.warn({ path, code: e.code, msg: e.message }, "provider error");
        return fail(PROVIDER_STATUS[e.code] ?? 502, e.code, e.message);
      }
      log.error({ path, err: (e as Error).message, stack: (e as Error).stack }, "unhandled api error");
      return fail(500, "INTERNAL", "Unexpected server error");
    }
  };
}

/** Configured public origin (DNA_APP_URL), without a trailing slash. */
export function appOrigin(): string | undefined {
  const u = process.env.DNA_APP_URL;
  if (!u) return undefined;
  try {
    return new URL(u).origin;
  } catch {
    return undefined;
  }
}

export function parseQuery<S extends ZodTypeAny>(req: NextRequest, schema: S): zInfer<S> {
  return schema.parse(Object.fromEntries(req.nextUrl.searchParams));
}

export async function parseBody<S extends ZodTypeAny>(req: NextRequest, schema: S): Promise<zInfer<S>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError(400, "INVALID_JSON", "Request body must be valid JSON");
  }
  return schema.parse(body);
}

export function networkOr404(slug: string): NetworkContext {
  const n = resolveNetwork(slug);
  if (!n) throw new HttpError(404, "UNKNOWN_NETWORK", `Network "${slug}" is not supported or not enabled.`);
  return n;
}

export const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
export function addressOr400(a: string) {
  if (!ADDRESS_RE.test(a)) throw new HttpError(400, "INVALID_ADDRESS", "Not a valid EVM address.");
  return a.toLowerCase();
}

export function requireFeature(ws: WorkspaceCtx, feature: Feature, network?: NetworkContext | null) {
  if (!can(ws.workspace.plan, feature, network)) throw new HttpError(402, "PLAN_REQUIRED", `This feature requires Wallet DNA Pro (available on the demo network for evaluation).`, { feature });
}
