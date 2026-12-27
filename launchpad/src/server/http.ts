import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { isAddress, type Address } from "viem";
import { z, ZodError } from "zod";
import { getDb } from "./db";

/** An error whose message is safe and useful to show. */
export class UserError extends Error { constructor(message: string, readonly status = 400) { super(message); } }

type Ctx = { params: Promise<Record<string, string>> };
export function route(fn: (req: NextRequest, params: Record<string, string>) => Promise<unknown>) {
  return async (req: NextRequest, ctx: Ctx) => {
    try {
      const out = await fn(req, (await ctx?.params) ?? {});
      return out instanceof Response ? out : NextResponse.json(out, { headers: { "cache-control": "no-store" } });
    } catch (e) {
      if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: e.status });
      if (e instanceof ZodError) { const i = e.issues[0]; return NextResponse.json({ error: `${i.path.length ? `${i.path.join(".")}: ` : ""}${i.message}` }, { status: 400 }); }
      console.error("[api]", req.nextUrl.pathname, e);
      return NextResponse.json({ error: "Something went wrong on our side. Try again." }, { status: 500 });
    }
  };
}
export async function body<T extends z.ZodType>(req: NextRequest, schema: T, maxBytes = 32_768): Promise<z.infer<T>> {
  // Requiring JSON also blocks cross-site form posts.
  if (!req.headers.get("content-type")?.includes("application/json")) throw new UserError("Send JSON.", 415);
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) throw new UserError("That request is too large.", 413);
  const text = await req.text();
  if (Buffer.byteLength(text) > maxBytes) throw new UserError("That request is too large.", 413);
  let json: unknown;
  try { json = JSON.parse(text); } catch { throw new UserError("Invalid JSON."); }
  return schema.parse(json);
}
export const zAddress = z.string().refine((s) => isAddress(s, { strict: false }), "must be a valid address").transform((s) => s.toLowerCase() as Address);
export const zAmount = z.string().regex(/^\d{1,40}$/, "must be a whole number").transform(BigInt);
export const zHex = (bytes: number) => z.string().regex(new RegExp(`^0x[0-9a-fA-F]{${bytes * 2}}$`), `must be ${bytes} bytes of hex`).transform((s) => s as `0x${string}`);
export const queryAddress = (req: NextRequest, key = "account") => zAddress.parse(req.nextUrl.searchParams.get(key) ?? "");

export const clientIp = (req: NextRequest) => (req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local").trim().slice(0, 64);

/** Fixed-window limiter kept in the database, so it holds across server instances. */
export async function rateLimit(key: string, limit: number, windowSeconds: number) {
  const db = await getDb();
  const start = Math.floor(Date.now() / 1000 / windowSeconds) * windowSeconds;
  const id = `${key}:${windowSeconds}`;
  const row = await db.insertInto("rate_limits").values({ key: id, window_start: start, count: 1 })
    .onConflict((c) => c.column("key").doUpdateSet((eb) => ({
      count: eb.case().when("rate_limits.window_start", "=", start).then(eb("rate_limits.count", "+", 1)).else(1).end(), window_start: start,
    }))).returning("count").executeTakeFirstOrThrow();
  if (row.count > limit) {
    const wait = start + windowSeconds - Math.floor(Date.now() / 1000);
    throw new UserError(`Too many requests. Try again in ${wait < 90 ? `${wait} seconds` : `${Math.ceil(wait / 60)} minutes`}.`, 429);
  }
}
