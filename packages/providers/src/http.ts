export type ProviderErrorCode = "NOT_CONFIGURED" | "RATE_LIMITED" | "TIMEOUT" | "UNAVAILABLE" | "NOT_FOUND" | "BAD_RESPONSE";

export class ProviderError extends Error {
  constructor(
    readonly provider: string,
    readonly code: ProviderErrorCode,
    message: string,
    readonly status?: number,
  ) {
    super(`${provider}: ${message}`);
  }
}

export interface FetchOpts {
  provider: string;
  timeoutMs?: number;
  retries?: number;
  headers?: Record<string, string>;
  method?: string;
  body?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * fetch with timeout, retry with exponential backoff on 429/5xx/network
 * errors, and Retry-After support. 404 is not retried.
 */
export async function request(url: string, o: FetchOpts): Promise<Response> {
  return fetchRead(url, o, async (res) => res);
}

/**
 * Like request(), but reads the body inside the retry loop so a connection
 * dropped mid-body ("terminated", socket reset) is retried like any other
 * network error instead of escaping to the caller.
 */
export async function fetchRead<T>(url: string, o: FetchOpts, read: (res: Response) => Promise<T>): Promise<T> {
  const retries = o.retries ?? 3;
  let lastErr: ProviderError | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 20_000);
    try {
      const res = await fetch(url, { method: o.method ?? "GET", headers: o.headers, body: o.body, signal: ctrl.signal });
      if (res.ok) return await read(res);
      if (res.status === 404) throw new ProviderError(o.provider, "NOT_FOUND", `not found (${new URL(url).pathname})`, 404);
      if (res.status === 401 || res.status === 403) throw new ProviderError(o.provider, "NOT_CONFIGURED", `access denied (HTTP ${res.status}); check the API key`, res.status);
      const retryAfter = Number(res.headers.get("retry-after"));
      lastErr = new ProviderError(o.provider, res.status === 429 ? "RATE_LIMITED" : "UNAVAILABLE", `HTTP ${res.status}`, res.status);
      await res.body?.cancel();
      if (attempt < retries) await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 500 * 2 ** attempt + Math.random() * 250);
    } catch (e) {
      if (e instanceof ProviderError && (e.code === "NOT_FOUND" || e.code === "NOT_CONFIGURED")) throw e;
      if (e instanceof ProviderError) lastErr = e;
      else lastErr = new ProviderError(o.provider, (e as Error).name === "AbortError" ? "TIMEOUT" : "UNAVAILABLE", (e as Error).message);
      if (attempt < retries) await sleep(500 * 2 ** attempt);
    } finally {
      clearTimeout(t);
    }
  }
  throw lastErr!;
}

export async function getJson<T = unknown>(url: string, o: FetchOpts): Promise<T> {
  const text = await fetchRead(url, o, (res) => res.text());
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ProviderError(o.provider, "BAD_RESPONSE", "invalid JSON");
  }
}

export const getText = (url: string, o: FetchOpts) => fetchRead(url, o, (res) => res.text());
export const getBytes = (url: string, o: FetchOpts) => fetchRead(url, o, async (res) => new Uint8Array(await res.arrayBuffer()));

/** Simple async concurrency limiter + minimum spacing between calls (per provider). */
export class Throttle {
  private active = 0;
  private queue: (() => void)[] = [];
  private last = 0;
  constructor(
    private readonly concurrency: number,
    private readonly minIntervalMs: number,
  ) {}
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.concurrency) await new Promise<void>((r) => this.queue.push(r));
    this.active++;
    try {
      const wait = this.last + this.minIntervalMs - Date.now();
      this.last = Math.max(Date.now(), this.last + this.minIntervalMs);
      if (wait > 0) await sleep(wait);
      return await fn();
    } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }
}
