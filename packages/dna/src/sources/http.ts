import { ProviderError } from "@radar/core";

export interface HttpOptions {
  provider: string;
  headers?: Record<string, string>;
  /** Attempts after the first one, for 429, 5xx, timeouts and network errors. */
  retries?: number;
  timeoutMs?: number;
  /** Base backoff; doubled per attempt. A Retry-After header wins when present. */
  backoffMs?: number;
  /** Status codes that mean "no data" rather than an error; they resolve to `null`. */
  notFound?: number[];
  sleep?: (ms: number) => Promise<void>;
}

export const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Retry-After in seconds or as an HTTP date; capped at 60s. */
function retryAfterMs(res: Response): number | null {
  const h = res.headers.get("retry-after");
  if (!h) return null;
  const s = Number(h);
  const ms = Number.isFinite(s) ? s * 1000 : Date.parse(h) - Date.now();
  return Number.isFinite(ms) && ms >= 0 ? Math.min(ms, 60_000) : null;
}

/**
 * GET a JSON document with a timeout, bounded retries and exponential backoff
 * on 429/5xx/network errors (honouring Retry-After). Other non-2xx responses
 * fail immediately with a typed ProviderError; statuses listed in `notFound`
 * resolve to null so callers can report the data as unavailable.
 */
export async function getJson<T>(url: string, opts: HttpOptions): Promise<T | null> {
  const p = opts.provider;
  const retries = opts.retries ?? 3;
  const sleep = opts.sleep ?? realSleep;
  let last = new ProviderError("PROVIDER_ERROR", `${p} failed`, p);
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 20_000);
    let wait = (opts.backoffMs ?? 1_000) * 2 ** attempt;
    try {
      const res = await fetch(url, { signal: ctrl.signal, headers: { accept: "application/json", ...opts.headers } });
      if (opts.notFound?.includes(res.status)) return null;
      if (res.status === 429 || res.status >= 500) {
        last = new ProviderError(res.status === 429 ? "RATE_LIMITED" : "PROVIDER_ERROR", `${p} returned ${res.status}`, p);
        wait = retryAfterMs(res) ?? wait;
      } else if (res.status === 401 || res.status === 403) {
        throw new ProviderError("PROVIDER_NOT_CONFIGURED", `${p} rejected the API key (${res.status})`, p);
      } else if (!res.ok) {
        throw new ProviderError("PROVIDER_ERROR", `${p} returned ${res.status}`, p);
      } else {
        return (await res.json()) as T;
      }
    } catch (e) {
      if (e instanceof ProviderError) throw e;
      last = (e as Error).name === "AbortError" ? new ProviderError("TIMEOUT", `${p} timed out`, p) : new ProviderError("PROVIDER_ERROR", `${p}: ${(e as Error).message}`, p, e);
    } finally {
      clearTimeout(timer);
    }
    if (attempt < retries) await sleep(wait);
  }
  throw last;
}

/** Shared trimming of a newest-first, possibly truncated history to a consistent window. */
export function windowStartOf(streams: { truncated: boolean; timestamps: number[] }[]): number {
  let start = 0;
  for (const s of streams) if (s.truncated && s.timestamps.length) start = Math.max(start, Math.min(...s.timestamps));
  return start;
}

/** "0.0012" (native units) -> wei decimal string; null when unparsable. */
export function unitsToWei(s: string | null | undefined, decimals = 18): string | undefined {
  if (!s || !/^\d+(\.\d+)?$/.test(s)) return undefined;
  const [i, f = ""] = s.split(".");
  return BigInt((i ?? "0") + f.slice(0, decimals).padEnd(decimals, "0")).toString();
}
