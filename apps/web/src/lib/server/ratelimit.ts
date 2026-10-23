import "server-only";
import { Redis } from "ioredis";

let redis: Redis | null | undefined;
function getRedis(): Redis | null {
  if (redis !== undefined) return redis;
  redis = process.env.REDIS_URL ? new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1, enableOfflineQueue: false, lazyConnect: false }) : null;
  redis?.on("error", () => {});
  return redis;
}

const mem = new Map<string, { count: number; reset: number }>();

export interface RateResult {
  allowed: boolean;
  remaining: number;
  resetMs: number;
}

/**
 * Fixed-window limiter. Uses Redis when REDIS_URL is set (shared across
 * serverless instances); otherwise a per-instance in-memory window.
 */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<RateResult> {
  const r = getRedis();
  const bucket = Math.floor(Date.now() / windowMs);
  const k = `rl:${key}:${bucket}`;
  if (r && r.status === "ready") {
    try {
      const n = await r.multi().incr(k).pexpire(k, windowMs).exec();
      const count = Number(n?.[0]?.[1] ?? 0);
      return { allowed: count <= limit, remaining: Math.max(0, limit - count), resetMs: (bucket + 1) * windowMs - Date.now() };
    } catch {
      /* fall through to memory */
    }
  }
  const e = mem.get(k) ?? { count: 0, reset: (bucket + 1) * windowMs };
  e.count++;
  mem.set(k, e);
  if (mem.size > 10_000) for (const [kk, v] of mem) if (v.reset < Date.now()) mem.delete(kk);
  return { allowed: e.count <= limit, remaining: Math.max(0, limit - e.count), resetMs: e.reset - Date.now() };
}
