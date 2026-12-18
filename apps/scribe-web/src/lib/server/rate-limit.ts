import "server-only";
import Redis from "ioredis";

let redis: Redis | null | undefined;
const mem = new Map<string, { n: number; reset: number }>();

function client() {
  if (redis !== undefined) return redis;
  redis = process.env.REDIS_URL ? new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1, enableOfflineQueue: false, lazyConnect: false }) : null;
  redis?.on("error", () => undefined);
  return redis;
}

/** Fixed-window limiter: Redis when configured (shared across instances), memory otherwise. */
export async function rateLimit(key: string, max: number, windowSec: number): Promise<{ ok: boolean; remaining: number }> {
  const r = client();
  if (r && r.status === "ready") {
    try {
      const k = `scribe:rl:${key}:${Math.floor(Date.now() / 1000 / windowSec)}`;
      const n = await r.incr(k);
      if (n === 1) await r.expire(k, windowSec);
      return { ok: n <= max, remaining: Math.max(0, max - n) };
    } catch {
      /* fall through to memory */
    }
  }
  const now = Date.now();
  const e = mem.get(key);
  if (!e || e.reset < now) {
    mem.set(key, { n: 1, reset: now + windowSec * 1000 });
    if (mem.size > 10_000) for (const [k, v] of mem) if (v.reset < now) mem.delete(k);
    return { ok: true, remaining: max - 1 };
  }
  e.n++;
  return { ok: e.n <= max, remaining: Math.max(0, max - e.n) };
}
