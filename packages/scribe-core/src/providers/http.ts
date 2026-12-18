export class ProviderError extends Error {
  constructor(
    readonly provider: string,
    message: string,
    readonly status?: number,
    readonly retryable = false,
  ) {
    super(`[${provider}] ${message}`);
  }
}

export type HttpOptions = {
  provider: string;
  timeoutMs?: number;
  retries?: number;
  headers?: Record<string, string>;
  method?: string;
  body?: string;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** fetch with timeout, bounded retries on 429/5xx/network errors (exponential backoff + jitter). */
export async function httpRequest(url: string, opts: HttpOptions & { as: "json" | "text" | "bytes" }): Promise<unknown> {
  const retries = opts.retries ?? 2;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 15_000);
    try {
      const res = await fetch(url, {
        method: opts.method ?? "GET",
        body: opts.body,
        headers: { "user-agent": "scribe-agent/0.1", ...opts.headers },
        signal: ctrl.signal,
      });
      if (res.status === 404) throw new ProviderError(opts.provider, `not found: ${new URL(url).pathname}`, 404, false);
      if (!res.ok) {
        const retryable = res.status === 429 || res.status >= 500;
        const text = (await res.text().catch(() => "")).slice(0, 200);
        throw new ProviderError(opts.provider, `HTTP ${res.status} ${text}`, res.status, retryable);
      }
      if (opts.as === "json") return await res.json();
      if (opts.as === "text") return await res.text();
      return new Uint8Array(await res.arrayBuffer());
    } catch (e) {
      lastErr = e instanceof ProviderError ? e : new ProviderError(opts.provider, e instanceof Error ? e.message : String(e), undefined, true);
      if (!(lastErr as ProviderError).retryable || attempt === retries) throw lastErr;
      await sleep(400 * 2 ** attempt + Math.random() * 200);
    } finally {
      clearTimeout(t);
    }
  }
  throw lastErr;
}

export const getJson = <T>(url: string, o: HttpOptions) => httpRequest(url, { ...o, as: "json" }) as Promise<T>;
export const getText = (url: string, o: HttpOptions) => httpRequest(url, { ...o, as: "text" }) as Promise<string>;
export const getBytes = (url: string, o: HttpOptions) => httpRequest(url, { ...o, as: "bytes" }) as Promise<Uint8Array>;
