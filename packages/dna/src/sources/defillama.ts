import { fetchJson } from "@radar/core";
import type { NetworkContext, PricePoint, PriceRequest, PriceSource } from "../types";
import { HOUR, hourBucket, priceKey } from "../util";

/** DefiLlama chain identifiers. Robinhood Chain is absent until DefiLlama indexes it. */
export const LLAMA_CHAINS: Record<number, string> = {
  1: "ethereum",
  8453: "base",
  42161: "arbitrum",
  10: "optimism",
  137: "polygon",
  56: "bsc",
  43114: "avax",
};

/** Native asset price ids (coingecko ids via DefiLlama). */
const NATIVE: Record<number, string> = { 1: "coingecko:ethereum", 8453: "coingecko:ethereum", 42161: "coingecko:ethereum", 10: "coingecko:ethereum", 137: "coingecko:matic-network", 56: "coingecko:binancecoin", 43114: "coingecko:avalanche-2" };

/**
 * Keyless historical and current token prices from DefiLlama's coins API
 * (coins.llama.fi). Coverage: tokens DefiLlama prices (mostly tokens with
 * meaningful DEX liquidity). Historical prices are matched within ±6 hours;
 * anything further is treated as unavailable. Does not provide volume history.
 */
export class DefiLlamaPriceSource implements PriceSource {
  readonly name = "defillama";
  constructor(private readonly base = "https://coins.llama.fi", private readonly batch = 60) {}

  private coinId(asset: string, n: NetworkContext): string | null {
    if (asset === "native") return NATIVE[n.chainId] ?? null;
    const chain = LLAMA_CHAINS[n.chainId];
    return chain ? `${chain}:${asset.toLowerCase()}` : null;
  }

  async historical(reqs: PriceRequest[], n: NetworkContext): Promise<Map<string, PricePoint>> {
    const out = new Map<string, PricePoint>();
    const byCoin = new Map<string, { asset: string; ts: number[] }>();
    for (const r of reqs) {
      const id = this.coinId(r.asset, n);
      if (!id) continue;
      const e = byCoin.get(id) ?? { asset: r.asset, ts: [] };
      const b = hourBucket(r.timestamp);
      if (!e.ts.includes(b)) e.ts.push(b);
      byCoin.set(id, e);
    }
    // Chunk requests: at most `batch` timestamps per call.
    const chunks: Record<string, number[]>[] = [];
    let cur: Record<string, number[]> = {};
    let size = 0;
    for (const [id, e] of byCoin) {
      for (let i = 0; i < e.ts.length; i += this.batch) {
        const part = e.ts.slice(i, i + this.batch);
        if (size + part.length > this.batch && size > 0) {
          chunks.push(cur);
          cur = {};
          size = 0;
        }
        cur[id] = [...(cur[id] ?? []), ...part];
        size += part.length;
      }
    }
    if (size) chunks.push(cur);
    const assetOf = new Map([...byCoin].map(([id, e]) => [id, e.asset]));
    for (const c of chunks) {
      type R = { coins: Record<string, { prices: { timestamp: number; price: number; confidence?: number }[] }> };
      const r = await fetchJson<R>(`${this.base}/batchHistorical?coins=${encodeURIComponent(JSON.stringify(c))}&searchWidth=6h`, { provider: "defillama", timeoutMs: 20_000 });
      for (const [id, wanted] of Object.entries(c)) {
        const got = r.coins?.[id]?.prices ?? [];
        const asset = assetOf.get(id)!;
        for (const ts of wanted) {
          let best: { timestamp: number; price: number } | undefined;
          for (const p of got) if (!best || Math.abs(p.timestamp - ts) < Math.abs(best.timestamp - ts)) best = p;
          if (best && Math.abs(best.timestamp - ts) <= 6 * HOUR && best.price > 0) out.set(priceKey(asset, ts), { usd: best.price, source: "defillama", timestamp: best.timestamp });
        }
      }
    }
    return out;
  }

  async current(assets: string[], n: NetworkContext): Promise<Map<string, PricePoint>> {
    const out = new Map<string, PricePoint>();
    const ids = assets.map((a) => [a, this.coinId(a, n)] as const).filter((x): x is readonly [string, string] => Boolean(x[1]));
    for (let i = 0; i < ids.length; i += 80) {
      const part = ids.slice(i, i + 80);
      type R = { coins: Record<string, { price: number; timestamp: number }> };
      const r = await fetchJson<R>(`${this.base}/prices/current/${part.map((x) => x[1]).join(",")}`, { provider: "defillama" });
      for (const [a, id] of part) {
        const p = r.coins?.[id];
        if (p && p.price > 0) out.set(a, { usd: p.price, source: "defillama", timestamp: p.timestamp });
      }
    }
    return out;
  }

  async firstRecorded(assets: string[], n: NetworkContext): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    const ids = assets.map((a) => [a, this.coinId(a, n)] as const).filter((x): x is readonly [string, string] => Boolean(x[1]));
    for (let i = 0; i < ids.length; i += 80) {
      const part = ids.slice(i, i + 80);
      type R = { coins: Record<string, { timestamp: number }> };
      const r = await fetchJson<R>(`${this.base}/prices/first/${part.map((x) => x[1]).join(",")}`, { provider: "defillama" });
      for (const [a, id] of part) {
        const p = r.coins?.[id];
        if (p?.timestamp) out.set(a, p.timestamp);
      }
    }
    return out;
  }
}

/** A price source that returns nothing; used for networks without a price provider. */
export class NullPriceSource implements PriceSource {
  readonly name = "none";
  async historical() {
    return new Map<string, PricePoint>();
  }
  async current() {
    return new Map<string, PricePoint>();
  }
}
