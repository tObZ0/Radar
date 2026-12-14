import { z } from "zod";
import { ProviderError, Throttle, getJson } from "./http";

// ───────────────────────────── BTC / fiat price

export interface BtcPriceQuote {
  usd: number;
  at: Date;
  source: string;
}

/** mempool.space `/api/v1/prices` (public, no key). */
export async function fetchBtcPrice(baseUrl = "https://mempool.space/api"): Promise<BtcPriceQuote> {
  const j = await getJson<{ time: number; USD: number }>(baseUrl.replace(/\/$/, "") + "/v1/prices", { provider: "mempool-prices", retries: 2 });
  if (!(j.USD > 0)) throw new ProviderError("mempool-prices", "BAD_RESPONSE", "missing USD price");
  return { usd: j.USD, at: new Date(j.time * 1000), source: "mempool.space" };
}

// ───────────────────────────── Rune market data

export interface RuneMarketQuote {
  runeId: string;
  source: string;
  /** Sats per whole unit (after divisibility). */
  priceSats: number | null;
  floorSats: number | null;
  volume24hSats: number | null;
  marketCapSats: number | null;
  listings: number | null;
}

export interface MarketProvider {
  readonly name: string;
  readonly configured: boolean;
  quote(rune: { id: string; name: string; spacedName: string }): Promise<RuneMarketQuote | null>;
}

const num = z.union([z.number(), z.string()]).transform((v) => Number(v)).pipe(z.number().finite()).nullish();

/**
 * Magic Eden Runes market API (`/v2/ord/btc/runes/market/{rune}/info`).
 * Only fields that parse as numbers are kept; anything missing stays null
 * and is shown as unavailable. An API key (Bearer) raises rate limits.
 */
export class MagicEdenMarket implements MarketProvider {
  readonly name = "magiceden";
  readonly configured = true;
  private throttle = new Throttle(1, 600);
  constructor(
    private readonly baseUrl = "https://api-mainnet.magiceden.dev",
    private readonly apiKey?: string,
  ) {}
  private static schema = z
    .object({
      floorUnitPrice: z.object({ value: num }).passthrough().nullish(),
      marketCap: num,
      volume: z.object({ "1d": num }).passthrough().nullish(),
      listedCount: num,
    })
    .passthrough();

  async quote(rune: { id: string; name: string }): Promise<RuneMarketQuote | null> {
    const headers: Record<string, string> = { accept: "application/json" };
    if (this.apiKey) headers.authorization = `Bearer ${this.apiKey}`;
    let raw: unknown;
    try {
      raw = await this.throttle.run(() => getJson(`${this.baseUrl}/v2/ord/btc/runes/market/${encodeURIComponent(rune.name)}/info`, { provider: this.name, headers, retries: 1 }));
    } catch (e) {
      if (e instanceof ProviderError && e.code === "NOT_FOUND") return null; // not traded there
      throw e;
    }
    const p = MagicEdenMarket.schema.safeParse(raw);
    if (!p.success) throw new ProviderError(this.name, "BAD_RESPONSE", "unexpected market response shape");
    const floor = p.data.floorUnitPrice?.value ?? null;
    return {
      runeId: rune.id,
      source: this.name,
      priceSats: floor,
      floorSats: floor,
      volume24hSats: p.data.volume?.["1d"] ?? null,
      marketCapSats: p.data.marketCap ?? null,
      listings: p.data.listedCount ?? null,
    };
  }
}

/** Placeholder used when no market provider is configured: always unavailable, never invents data. */
export class NoMarket implements MarketProvider {
  readonly name = "none";
  readonly configured = false;
  async quote(): Promise<null> {
    return null;
  }
}
