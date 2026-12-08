import type { NetworkContext, PricePoint, PriceRequest, PriceSource } from "../types";
import { DAY, lc } from "../util";
import { getJson, realSleep, type HttpOptions } from "./http";

/** GeckoTerminal network slugs. Robinhood Chain is absent until GeckoTerminal indexes it. */
export const GECKO_NETWORKS: Record<number, string> = {
  1: "eth",
  8453: "base",
  42161: "arbitrum",
  10: "optimism",
  137: "polygon_pos",
  56: "bsc",
  43114: "avax",
};

/** Key used by the early-entry module: `${asset}@${entryTimestamp}`. */
export const volumeKey = (asset: string, ts: number) => `${asset}@${ts}`;

/** A provider of post-entry volume change only (no prices). */
export interface VolumeSource {
  readonly name: string;
  volumeChange(reqs: PriceRequest[], network: NetworkContext): Promise<Map<string, number>>;
  /**
   * Like volumeChange, plus the keys confirmed to have no data (no pool, no
   * candles, nothing traded before entry), as opposed to keys skipped because
   * of errors, rate limits or the per-call token cap. Used by persistent caches.
   */
  measure?(reqs: PriceRequest[], network: NetworkContext): Promise<{ values: Map<string, number>; missing: Set<string> }>;
}

interface PoolsResponse {
  data?: { attributes?: { address?: string; reserve_in_usd?: string | null } }[];
}
interface OhlcvResponse {
  data?: { attributes?: { ohlcv_list?: [number, number, number, number, number, number][] } };
}

export interface GeckoTerminalOptions {
  base?: string;
  /** Minimum spacing between requests (public API: ~30/min). */
  minIntervalMs?: number;
  /** Tokens resolved per call; entries for further tokens are left unavailable. */
  maxTokens?: number;
  now?: () => number;
  http?: Partial<HttpOptions>;
  sleep?: (ms: number) => Promise<void>;
}

const WINDOW_DAYS = 7;

/**
 * Post-entry volume change from GeckoTerminal's public API: the token's top
 * pool on the network (by GeckoTerminal's default ranking, i.e. today's top
 * pool), then daily OHLCV candles of that pool. The ratio is the pool's USD
 * volume on the entry day and the 6 days after, divided by the 7 days before.
 *
 * Requests are serialised and spaced (`minIntervalMs`) to stay under the
 * public rate limit, 429s back off (Retry-After honoured), and pools and
 * candles are cached in memory for the life of the process. Anything that
 * cannot be measured (no pool, no candles, empty "before" window, an "after"
 * window that has not elapsed yet) is left out of the result, never zero.
 */
export class GeckoTerminalVolumeSource implements VolumeSource {
  readonly name = "geckoterminal";
  private readonly base: string;
  private queue: Promise<unknown> = Promise.resolve();
  private lastAt = 0;
  /** Pool lookups and candle fetches, shared by concurrent callers; failures are evicted. */
  private pools = new Map<string, Promise<string | null>>();
  private inflight = new Map<string, Promise<Map<number, number> | null>>();
  /** `${chainId}:${pool}` -> day timestamp -> USD volume, plus the day ranges already fetched. */
  private candles = new Map<string, { byDay: Map<number, number>; ranges: [number, number][] }>();

  constructor(private readonly opts: GeckoTerminalOptions = {}) {
    this.base = (opts.base ?? "https://api.geckoterminal.com/api/v2").replace(/\/$/, "");
  }

  private now() {
    return this.opts.now ? this.opts.now() : Math.floor(Date.now() / 1000);
  }

  /** Serial, spaced request queue shared by every call on this instance. */
  private request<T>(path: string): Promise<T | null> {
    const run = async () => {
      const wait = this.lastAt + (this.opts.minIntervalMs ?? 2_100) - Date.now();
      if (wait > 0) await (this.opts.sleep ?? realSleep)(wait);
      try {
        return await getJson<T>(`${this.base}${path}`, { provider: "geckoterminal", notFound: [404], retries: 4, backoffMs: 2_000, timeoutMs: 15_000, sleep: this.opts.sleep, ...this.opts.http, headers: { accept: "application/json;version=20230302" } });
      } finally {
        this.lastAt = Date.now();
      }
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private topPool(net: string, chainId: number, token: string): Promise<string | null> {
    const k = `${chainId}:${token}`;
    const cached = this.pools.get(k);
    if (cached) return cached;
    const p = this.request<PoolsResponse>(`/networks/${net}/tokens/${token}/pools?page=1`).then((r) => {
      const pool = r?.data?.find((x) => x.attributes?.address)?.attributes?.address;
      return pool ? lc(pool) : null;
    });
    this.pools.set(k, p);
    p.catch(() => this.pools.delete(k));
    return p;
  }

  /** Daily volumes covering [from, to] (day timestamps), from cache when already fetched. */
  private dailyVolumes(net: string, chainId: number, pool: string, from: number, to: number): Promise<Map<number, number> | null> {
    const k = `${chainId}:${pool}:${from}:${to}`;
    const running = this.inflight.get(k);
    if (running) return running;
    const p = this.fetchDailyVolumes(net, chainId, pool, from, to).finally(() => this.inflight.delete(k));
    this.inflight.set(k, p);
    return p;
  }

  private async fetchDailyVolumes(net: string, chainId: number, pool: string, from: number, to: number): Promise<Map<number, number> | null> {
    const k = `${chainId}:${pool}`;
    const c = this.candles.get(k);
    if (c?.ranges.some(([a, b]) => a <= from && b >= to)) return c.byDay;
    const days = Math.round((to - from) / DAY) + 1;
    if (days > 1000) return null;
    const r = await this.request<OhlcvResponse>(`/networks/${net}/pools/${pool}/ohlcv/day?aggregate=1&before_timestamp=${to + DAY}&limit=${days}&currency=usd`);
    const list = r?.data?.attributes?.ohlcv_list;
    if (!list) return null;
    const byDay = c?.byDay ?? new Map<number, number>();
    for (const row of list) {
      const [t, , , , , vol] = row;
      if (Number.isFinite(t) && Number.isFinite(vol) && t >= from && t <= to) byDay.set(Math.floor(t / DAY) * DAY, vol);
    }
    // Days inside the requested range that have no candle had no trades.
    this.candles.set(k, { byDay, ranges: [...(c?.ranges ?? []), [from, to]] });
    return byDay;
  }

  async volumeChange(reqs: PriceRequest[], n: NetworkContext): Promise<Map<string, number>> {
    return (await this.measure(reqs, n)).values;
  }

  async measure(reqs: PriceRequest[], n: NetworkContext): Promise<{ values: Map<string, number>; missing: Set<string> }> {
    const out = new Map<string, number>();
    const missing = new Set<string>();
    const net = GECKO_NETWORKS[n.chainId];
    if (!net) return { values: out, missing };
    const now = this.now();
    const byToken = new Map<string, number[]>();
    for (const r of reqs) {
      if (r.asset === "native") continue;
      const day = Math.floor(r.timestamp / DAY) * DAY;
      // The "after" window must have fully elapsed.
      if (day + WINDOW_DAYS * DAY > now) continue;
      const list = byToken.get(lc(r.asset)) ?? [];
      list.push(r.timestamp);
      byToken.set(lc(r.asset), list);
    }
    let tokens = 0;
    for (const [token, stamps] of byToken) {
      if (tokens++ >= (this.opts.maxTokens ?? 15)) break;
      const days = stamps.map((t) => Math.floor(t / DAY) * DAY);
      const from = Math.min(...days) - WINDOW_DAYS * DAY;
      const to = Math.max(...days) + (WINDOW_DAYS - 1) * DAY;
      let vols: Map<number, number> | null = null;
      try {
        const pool = await this.topPool(net, n.chainId, token);
        if (pool) vols = await this.dailyVolumes(net, n.chainId, pool, from, to);
      } catch (e) {
        // One token failing leaves only that token unavailable; a persistent
        // rate limit ends the call with what was measured so far.
        if ((e as { code?: string }).code === "RATE_LIMITED") break;
        continue;
      }
      if (!vols || !vols.size) {
        for (const ts of stamps) missing.add(volumeKey(token, ts));
        continue;
      }
      for (const ts of stamps) {
        const d0 = Math.floor(ts / DAY) * DAY;
        let before = 0;
        let after = 0;
        for (let i = 1; i <= WINDOW_DAYS; i++) before += vols.get(d0 - i * DAY) ?? 0;
        for (let i = 0; i < WINDOW_DAYS; i++) after += vols.get(d0 + i * DAY) ?? 0;
        if (before > 0) out.set(volumeKey(token, ts), after / before);
        else missing.add(volumeKey(token, ts));
      }
    }
    return { values: out, missing };
  }
}

/**
 * Prices from one source, volume change from another. Lets DefiLlama remain
 * the price source while GeckoTerminal supplies only `volumeChange`.
 */
export class CompositePriceSource implements PriceSource {
  readonly name: string;
  readonly volumeName: string | null;
  constructor(private readonly prices: PriceSource, private readonly volume?: VolumeSource | null) {
    this.name = prices.name;
    this.volumeName = volume?.name ?? null;
    if (prices.firstRecorded) this.firstRecorded = (a, n) => prices.firstRecorded!(a, n);
    if (volume) this.volumeChange = (r, n) => volume.volumeChange(r, n);
    else if (prices.volumeChange) this.volumeChange = (r, n) => prices.volumeChange!(r, n);
  }
  historical(reqs: PriceRequest[], n: NetworkContext): Promise<Map<string, PricePoint>> {
    return this.prices.historical(reqs, n);
  }
  current(assets: string[], n: NetworkContext): Promise<Map<string, PricePoint>> {
    return this.prices.current(assets, n);
  }
  firstRecorded?: (assets: string[], n: NetworkContext) => Promise<Map<string, number>>;
  volumeChange?: (reqs: PriceRequest[], n: NetworkContext) => Promise<Map<string, number>>;
}
