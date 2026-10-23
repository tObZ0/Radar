import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodTypeAny, type infer as zInfer } from "zod";
import { ProviderError } from "@radar/core";
import { UnsupportedChainError } from "@radar/chains";
import { AuthError, getSession, type SessionInfo } from "./auth";
import { rateLimit } from "./ratelimit";
import { log } from "./log";

export interface ApiMeta {
  source?: string | string[];
  cursor?: string | null;
  generatedAt?: string;
  [k: string]: unknown;
}

export type ApiBody<T> = { ok: true; data: T; meta?: ApiMeta } | { ok: false; error: { code: string; message: string; details?: unknown } };

/** JSON with bigint support. */
const json = <T>(body: ApiBody<T>, init?: ResponseInit) =>
  new NextResponse(JSON.stringify(body, (_k, v) => (typeof v === "bigint" ? v.toString() : v)), {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });

export const ok = <T>(data: T, meta?: ApiMeta, headers?: Record<string, string>) => json<T>({ ok: true, data, meta }, { status: 200, headers });
export const fail = (status: number, code: string, message: string, details?: unknown) => json({ ok: false, error: { code, message, details } }, { status });

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const PROVIDER_STATUS: Record<string, number> = {
  NOT_A_CONTRACT: 404,
  NOT_ERC20: 422,
  UNSUPPORTED: 400,
  PROVIDER_NOT_CONFIGURED: 503,
  RATE_LIMITED: 503,
  TIMEOUT: 504,
  RPC_UNAVAILABLE: 502,
  PROVIDER_ERROR: 502,
};

interface Opts {
  /** requests per minute per IP */
  rpm?: number;
  auth?: boolean;
}

type Ctx<P> = { req: NextRequest; params: P; session: SessionInfo | null };

/** Wraps a route handler with rate limiting, auth, error mapping and structured logs. */
export function route<P = Record<string, string>>(opts: Opts, fn: (ctx: Ctx<P>) => Promise<Response>) {
  return async (req: NextRequest, ctx: { params: Promise<P> }) => {
    const started = Date.now();
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
    const path = req.nextUrl.pathname;
    try {
      const rl = await rateLimit(`${ip}:${path.split("/").slice(0, 4).join("/")}`, opts.rpm ?? 60, 60_000);
      if (!rl.allowed) return fail(429, "RATE_LIMITED", `Too many requests. Retry in ${Math.ceil(rl.resetMs / 1000)}s.`);
      const session = opts.auth ? await getSession() : null;
      if (opts.auth && !session) return fail(401, "UNAUTHENTICATED", "Sign in with your wallet to use this endpoint.");
      if (opts.auth && req.method !== "GET") {
        // CSRF: same-origin check for state-changing authenticated requests
        const origin = req.headers.get("origin");
        if (origin && origin !== req.nextUrl.origin && origin !== process.env.APP_URL) return fail(403, "BAD_ORIGIN", "Cross-origin request rejected");
      }
      const res = await fn({ req, params: await ctx.params, session });
      log.info({ path, method: req.method, status: res.status, ms: Date.now() - started }, "api");
      return res;
    } catch (e) {
      const ms = Date.now() - started;
      if (e instanceof ZodError) return fail(400, "INVALID_INPUT", e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; "), e.issues);
      if (e instanceof HttpError) return fail(e.status, e.code, e.message);
      if (e instanceof AuthError) return fail(401, "AUTH_FAILED", e.message);
      if (e instanceof UnsupportedChainError) return fail(400, "UNSUPPORTED_CHAIN", e.message);
      if (e instanceof ProviderError) {
        log.warn({ path, code: e.code, msg: e.message, ms }, "provider error");
        return fail(PROVIDER_STATUS[e.code] ?? 502, e.code, e.message);
      }
      log.error({ path, err: (e as Error).message, stack: (e as Error).stack, ms }, "unhandled api error");
      const msg = (e as Error).message ?? "";
      if (/fetch failed|ECONNREFUSED|ENOTFOUND|timed out|HTTP request failed/i.test(msg)) return fail(502, "UPSTREAM_UNAVAILABLE", "Blockchain data provider is unreachable. Try again shortly.");
      return fail(500, "INTERNAL", "Unexpected server error");
    }
  };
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
