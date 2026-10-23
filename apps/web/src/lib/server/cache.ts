import "server-only";

type Entry = { value: unknown; expires: number };
const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
const MAX = 2_000;

/**
 * Process-local TTL cache with single-flight. Only cache successful upstream
 * reads; errors propagate and are retried on the next request.
 */
export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const p = fn()
    .then((v) => {
      if (store.size >= MAX) store.delete(store.keys().next().value!);
      store.set(key, { value: v, expires: Date.now() + ttlMs });
      return v;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
