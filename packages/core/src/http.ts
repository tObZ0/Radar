import { ProviderError } from "./errors";

export interface FetchJsonOptions {
  timeoutMs?: number;
  retries?: number;
  provider: string;
  headers?: Record<string, string>;
}

class Retryable extends Error {
  constructor(public readonly error: ProviderError) {
    super(error.message);
  }
}

/** fetch with timeout, bounded retries on 429/5xx/network errors, and typed provider errors. */
export async function fetchJson<T>(url: string, opts: FetchJsonOptions): Promise<T> {
  const retries = opts.retries ?? 2;
  const p = opts.provider;
  let last: ProviderError = new ProviderError("PROVIDER_ERROR", `${p} failed`, p);
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 10_000);
    try {
      const res = await fetch(url, { signal: ctrl.signal, headers: { accept: "application/json", ...opts.headers } });
      if (res.status === 429) throw new Retryable(new ProviderError("RATE_LIMITED", `${p} rate limited`, p));
      if (res.status >= 500) throw new Retryable(new ProviderError("PROVIDER_ERROR", `${p} returned ${res.status}`, p));
      if (res.status === 403 && (res.headers.get("cf-mitigated") === "challenge" || (res.headers.get("server") ?? "").includes("cloudflare")))
        throw new ProviderError("PROVIDER_ERROR", `${p} refused the request with a bot challenge (HTTP 403 from Cloudflare). Server IPs are often blocked; configure an API key for this provider or another history provider for this network.`, p);
      if (!res.ok) throw new ProviderError("PROVIDER_ERROR", `${p} returned ${res.status}`, p);
      return (await res.json()) as T;
    } catch (e) {
      if (e instanceof ProviderError) throw e;
      if (e instanceof Retryable) last = e.error;
      else if ((e as Error).name === "AbortError") last = new ProviderError("TIMEOUT", `${p} timed out`, p);
      else last = new ProviderError("PROVIDER_ERROR", `${p}: ${(e as Error).message}`, p, e);
    } finally {
      clearTimeout(timer);
    }
    if (attempt < retries) await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));
  }
  throw last;
}
