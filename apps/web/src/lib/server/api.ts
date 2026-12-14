import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { Prisma } from "@rune/db";
import { BadInput, NotFound } from "@rune/intel";
import { ProviderError } from "@rune/providers";
import { currentUser, type SessionUser } from "./auth";
import { log } from "./log";
import { rateLimit } from "./ratelimit";
import { stringify } from "./json";

export class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly code = "ERROR") {
    super(message);
  }
}

export function clientIp(req: NextRequest): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

export function json(data: unknown, init: { status?: number; headers?: Record<string, string> } = {}) {
  return new NextResponse(stringify(data), { status: init.status ?? 200, headers: { "content-type": "application/json; charset=utf-8", ...init.headers } });
}

interface Ctx<P> { req: NextRequest; params: P; user: SessionUser | null; ip: string }
interface Opts {
  auth?: boolean;
  /** Requests per minute per IP (or per user when signed in). */
  rpm?: number;
  /** Cache-Control max-age seconds for public GETs. */
  maxAge?: number;
}

/**
 * Route wrapper: rate limiting, optional auth, same-origin check for writes,
 * error mapping (validation → 400, not found → 404, provider → 503) and
 * bigint-safe JSON. Handlers return plain data or a Response.
 */
export function route<P = Record<string, string>>(opts: Opts, handler: (c: Ctx<P>) => Promise<unknown>) {
  return async (req: NextRequest, ctx: { params: Promise<P> }) => {
    const ip = clientIp(req);
    try {
      const write = !["GET", "HEAD", "OPTIONS"].includes(req.method);
      if (write) assertSameOrigin(req);
      const user = opts.auth || write ? await currentUser() : await currentUserIfCookie(req);
      if (opts.auth && !user) throw new HttpError(401, "Sign in required", "UNAUTHENTICATED");
      const rl = await rateLimit(`${user ? "u:" + user.id : "ip:" + ip}:${req.nextUrl.pathname.split("/").slice(0, 4).join("/")}`, opts.rpm ?? 120, 60);
      if (!rl.ok) return json({ error: "RATE_LIMITED", message: "Too many requests. Try again shortly." }, { status: 429, headers: { "retry-after": String(rl.resetSec) } });
      const out = await handler({ req, params: (await ctx.params) as P, user, ip });
      if (out instanceof Response) return out;
      return json(out ?? { ok: true }, { headers: !write && opts.maxAge && !opts.auth ? { "cache-control": `public, max-age=${opts.maxAge}, stale-while-revalidate=${opts.maxAge * 4}` } : { "cache-control": "no-store" } });
    } catch (e) {
      return errorResponse(e, req);
    }
  };
}

async function currentUserIfCookie(req: NextRequest) {
  return req.cookies.has("rc_session") ? currentUser() : null;
}

function assertSameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin) throw new HttpError(403, "Missing Origin header", "CSRF");
  let o: URL;
  try {
    o = new URL(origin);
  } catch {
    throw new HttpError(403, "Bad Origin header", "CSRF");
  }
  const allowed = new Set([host, process.env.APP_URL ? new URL(process.env.APP_URL).host : null].filter(Boolean));
  if (!allowed.has(o.host)) throw new HttpError(403, "Cross-origin request refused", "CSRF");
}

export function errorResponse(e: unknown, req?: NextRequest) {
  if (e instanceof HttpError) return json({ error: e.code, message: e.message }, { status: e.status });
  if (e instanceof ZodError) return json({ error: "INVALID_INPUT", message: e.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") }, { status: 400 });
  if (e instanceof NotFound) return json({ error: "NOT_FOUND", message: e.message }, { status: 404 });
  if (e instanceof BadInput) return json({ error: "BAD_INPUT", message: e.message }, { status: 400 });
  if (e instanceof ProviderError) return json({ error: "PROVIDER_UNAVAILABLE", message: e.message }, { status: 503 });
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return json({ error: "CONFLICT", message: "Already exists" }, { status: 409 });
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") return json({ error: "NOT_FOUND", message: "Not found" }, { status: 404 });
  if (e instanceof Prisma.PrismaClientInitializationError) {
    log.error({ err: e.message }, "database unavailable");
    return json({ error: "DATABASE_UNAVAILABLE", message: "The database is unavailable." }, { status: 503 });
  }
  log.error({ err: e instanceof Error ? { message: e.message, stack: e.stack } : e, path: req?.nextUrl.pathname }, "unhandled API error");
  return json({ error: "INTERNAL", message: "Internal error" }, { status: 500 });
}

/** Parse URL search params against a zod schema. */
export function query<T>(req: NextRequest, schema: { parse: (v: unknown) => T }): T {
  return schema.parse(Object.fromEntries(req.nextUrl.searchParams));
}

export async function body<T>(req: NextRequest, schema: { parse: (v: unknown) => T }): Promise<T> {
  const text = await req.text();
  if (text.length > 100_000) throw new HttpError(413, "Request body too large");
  let v: unknown;
  try {
    v = text ? JSON.parse(text) : {};
  } catch {
    throw new HttpError(400, "Body must be JSON", "INVALID_INPUT");
  }
  return schema.parse(v);
}
