import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z, ZodError } from "zod";
import { plain } from "./serialize";
import { rateLimit } from "./rate-limit";
import { currentAdmin, type AdminIdentity } from "./auth";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code = "error",
  ) {
    super(message);
  }
}

export const ok = (data: unknown, init?: ResponseInit) => NextResponse.json(plain(data), init);

export function clientIp(req: NextRequest) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

type Opts = { admin?: boolean; limit?: { key: string; max: number; windowSec: number } };
type Handler<P> = (ctx: { req: NextRequest; params: P; admin: AdminIdentity | null; ip: string }) => Promise<Response | unknown>;

/** Route wrapper: rate limiting, same-origin enforcement for writes, admin auth, uniform errors. */
export function route<P = Record<string, string>>(fn: Handler<P>, opts: Opts = {}) {
  return async (req: NextRequest, ctx: { params: Promise<P> }) => {
    const ip = clientIp(req);
    try {
      const limit = opts.limit ?? { key: "api", max: 120, windowSec: 60 };
      const rl = await rateLimit(`${limit.key}:${ip}`, limit.max, limit.windowSec);
      if (!rl.ok) throw new ApiError(429, "Too many requests. Slow down.", "rate_limited");
      if (req.method !== "GET" && req.method !== "HEAD") {
        const origin = req.headers.get("origin");
        if (origin && origin !== new URL(req.url).origin && origin !== process.env.SCRIBE_APP_URL) throw new ApiError(403, "Cross-origin request refused", "forbidden");
      }
      const admin = await currentAdmin(req);
      if (opts.admin && !admin) throw new ApiError(401, "Sign in as an operator to do this.", "unauthorized");
      const params = (await ctx.params) as P;
      const out = await fn({ req, params, admin, ip });
      return out instanceof Response ? out : ok(out);
    } catch (e) {
      if (e instanceof ApiError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
      if (e instanceof ZodError) return NextResponse.json({ error: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), code: "invalid_input" }, { status: 400 });
      const msg = e instanceof Error ? e.message : String(e);
      const providerDown = /^\[[\w.-]+\]/.test(msg);
      console.error(JSON.stringify({ level: "error", component: "api", path: new URL(req.url).pathname, message: msg }));
      return NextResponse.json({ error: providerDown ? `Data provider error: ${msg}` : "Internal error", code: providerDown ? "provider_error" : "internal" }, { status: providerDown ? 502 : 500 });
    }
  };
}

export const query = <S extends z.ZodTypeAny>(req: NextRequest, schema: S): z.infer<S> => schema.parse(Object.fromEntries(new URL(req.url).searchParams));
export async function body<S extends z.ZodTypeAny>(req: NextRequest, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, "Request body must be JSON", "invalid_input");
  }
  return schema.parse(raw);
}
