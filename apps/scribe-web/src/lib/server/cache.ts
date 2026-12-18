import "server-only";
const store = new Map<string, { at: number; v: Promise<unknown> }>();

/** Short-lived memo for provider calls (dedupes concurrent requests, failures are not cached). */
export function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.v as Promise<T>;
  const v = fn().catch((e) => {
    store.delete(key);
    throw e;
  });
  store.set(key, { at: Date.now(), v });
  if (store.size > 2000) for (const [k, e] of store) if (Date.now() - e.at > 60_000) store.delete(k);
  return v;
}
