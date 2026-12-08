import { prisma } from "@radar/db";
import { DefiLlamaPriceSource, NullPriceSource } from "../sources/defillama";
import { DEMO_CHAIN_ID, DemoPriceSource } from "../sources/demo";
import type { NetworkContext, PricePoint, PriceRequest, PriceSource } from "../types";
import { hourBucket, priceKey } from "../util";
import { dnaConfig } from "./config";

const MISS_TTL_MS = 24 * 3_600_000;
const CURRENT_TTL_MS = 5 * 60_000;

/**
 * Persistent cache in front of a price source. Historical prices are
 * immutable, so hits are kept indefinitely; confirmed misses are retried after
 * 24h. Current prices are cached in memory for 5 minutes.
 */
export class CachedPriceSource implements PriceSource {
  readonly name: string;
  private currentCache = new Map<string, { p: PricePoint; at: number }>();
  constructor(private readonly inner: PriceSource) {
    this.name = inner.name;
  }

  async historical(reqs: PriceRequest[], n: NetworkContext): Promise<Map<string, PricePoint>> {
    const out = new Map<string, PricePoint>();
    const keyOf = (r: PriceRequest) => `${n.chainId}:${priceKey(r.asset, r.timestamp)}`;
    const keys = [...new Set(reqs.map(keyOf))];
    const rows = keys.length ? await prisma.dnaPriceCache.findMany({ where: { key: { in: keys } } }) : [];
    const hit = new Map(rows.map((r) => [r.key, r]));
    const missing: PriceRequest[] = [];
    for (const r of reqs) {
      const row = hit.get(keyOf(r));
      if (row && row.usd !== null) out.set(priceKey(r.asset, r.timestamp), { usd: row.usd, source: row.source, timestamp: hourBucket(r.timestamp) });
      else if (!row || Date.now() - row.createdAt.getTime() > MISS_TTL_MS) missing.push(r);
    }
    if (missing.length) {
      const got = await this.inner.historical(missing, n);
      for (const [k, v] of got) out.set(k, v);
      const seen = new Set<string>();
      const data = missing
        .map((r) => {
          const k = keyOf(r);
          if (seen.has(k)) return null;
          seen.add(k);
          const p = got.get(priceKey(r.asset, r.timestamp));
          return { key: k, usd: p?.usd ?? null, source: p?.source ?? this.inner.name };
        })
        .filter((x): x is { key: string; usd: number | null; source: string } => x !== null);
      if (data.length) {
        await prisma.dnaPriceCache.deleteMany({ where: { key: { in: data.filter((d) => hit.has(d.key)).map((d) => d.key) } } });
        await prisma.dnaPriceCache.createMany({ data, skipDuplicates: true });
      }
    }
    return out;
  }

  async current(assets: string[], n: NetworkContext): Promise<Map<string, PricePoint>> {
    const out = new Map<string, PricePoint>();
    const need: string[] = [];
    for (const a of assets) {
      const c = this.currentCache.get(`${n.chainId}:${a}`);
      if (c && Date.now() - c.at < CURRENT_TTL_MS) out.set(a, c.p);
      else need.push(a);
    }
    if (need.length) {
      const got = await this.inner.current(need, n);
      for (const [a, p] of got) {
        out.set(a, p);
        this.currentCache.set(`${n.chainId}:${a}`, { p, at: Date.now() });
      }
    }
    return out;
  }

  firstRecorded = async (assets: string[], n: NetworkContext) => (this.inner.firstRecorded ? this.inner.firstRecorded(assets, n) : new Map<string, number>());
}

let live: CachedPriceSource | undefined;

export function priceSourceFor(n: NetworkContext): PriceSource {
  if (n.chainId === DEMO_CHAIN_ID) return new DemoPriceSource();
  const cfg = dnaConfig();
  if (cfg.DNA_PRICE_PROVIDER === "none") return new NullPriceSource();
  live ??= new CachedPriceSource(new DefiLlamaPriceSource(cfg.DEFILLAMA_COINS_URL));
  return live;
}
