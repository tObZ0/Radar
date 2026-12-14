import "server-only";

const store = new Map<string, { at: number; value: Promise<unknown> }>();

/** Short TTL memo with single-flight: concurrent callers share one query. Failures are not cached. */
export function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as Promise<T>;
  const value = fn();
  store.set(key, { at: Date.now(), value });
  value.catch(() => store.delete(key));
  if (store.size > 2000) for (const [k, v] of store) if (Date.now() - v.at > 60_000) store.delete(k);
  return value;
}
