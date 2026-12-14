import "server-only";
import { redis } from "./redis";

const mem = new Map<string, { n: number; reset: number }>();

export interface RateResult { ok: boolean; remaining: number; resetSec: number }

/** Fixed-window limiter. Redis when available (shared across instances), process memory otherwise. */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<RateResult> {
  const r = redis();
  const bucket = Math.floor(Date.now() / 1000 / windowSec);
  const k = `rl:${key}:${bucket}`;
  const resetSec = (bucket + 1) * windowSec - Math.floor(Date.now() / 1000);
  if (r && r.status === "ready") {
    try {
      const [[, n]] = (await r.multi().incr(k).expire(k, windowSec + 1).exec()) as [[unknown, number]];
      return { ok: n <= limit, remaining: Math.max(0, limit - n), resetSec };
    } catch {
      /* fall through to memory */
    }
  }
  const now = Date.now();
  const e = mem.get(k);
  if (!e || e.reset < now) {
    mem.set(k, { n: 1, reset: now + windowSec * 1000 });
    if (mem.size > 10_000) for (const [kk, v] of mem) if (v.reset < now) mem.delete(kk);
    return { ok: true, remaining: limit - 1, resetSec };
  }
  e.n++;
  return { ok: e.n <= limit, remaining: Math.max(0, limit - e.n), resetSec };
}
