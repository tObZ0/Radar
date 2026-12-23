/**
 * The ETH/ZEC rate used to size each holder's ZEC payment (zatoshi per 1 ETH).
 * The desk converts the settled ETH into ZEC on its own venue; this rate decides how much ZEC each allocation is
 * worth, and the rate used is part of every payout log line.
 */
export interface PriceSource {
  zatPerEth(): Promise<bigint>;
}

export class FixedPrice implements PriceSource {
  constructor(private readonly zecPerEth: number) {
    if (!(zecPerEth > 0)) throw new Error("ZEC_PER_ETH must be positive");
  }
  async zatPerEth() {
    return BigInt(Math.round(this.zecPerEth * 1e8));
  }
}

/** Public spot prices from CoinGecko (USD legs), refused if either price is missing. */
export class CoinGeckoPrice implements PriceSource {
  constructor(private readonly url = "https://api.coingecko.com/api/v3/simple/price?ids=ethereum,zcash&vs_currencies=usd") {}
  async zatPerEth() {
    const res = await fetch(this.url);
    if (!res.ok) throw new Error(`price source returned ${res.status}`);
    const body = (await res.json()) as { ethereum?: { usd?: number }; zcash?: { usd?: number } };
    const eth = body.ethereum?.usd;
    const zec = body.zcash?.usd;
    if (!eth || !zec) throw new Error("price source is missing ETH or ZEC");
    return BigInt(Math.round((eth / zec) * 1e8));
  }
}
