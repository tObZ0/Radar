import { getAddress, zeroAddress, type Address, type PublicClient } from "viem";
import type { ChainConfig, DexDeployment } from "@radar/chains";
import { erc20Abi, v2FactoryAbi, v2PairAbi, v3FactoryAbi, v3PoolAbi, V3_FEE_TIERS } from "./abis";
import { measured, unavailable, type Measured } from "./errors";
import { toFloat, v2Price, v3PriceToken0InToken1 } from "./units";

export interface DiscoveredPool {
  chainId: number;
  dexId: string;
  dexName: string;
  kind: DexDeployment["kind"];
  address: Address;
  token0: Address;
  token1: Address;
  fee?: number;
  baseToken: Address;
  quoteToken: Address;
  quoteSymbol: string;
  /** Raw reserves (v2) or pool token balances (v3). */
  baseAmount: string;
  quoteAmount: string;
  /** Spot price of base in quote units. */
  priceInQuote: number | null;
  /** Total pool value expressed in quote units. */
  liquidityInQuote: number;
  liquidityUsd: number | null;
  priceUsd: number | null;
}

interface Quote {
  address: Address;
  symbol: string;
  decimals: number;
  usd: number | null; // USD value of 1 quote unit when known
}

/** Pools below this USD depth do not produce a reported price. */
export const MIN_PRICE_LIQUIDITY_USD = 1_000;

const sameAddr = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

async function discoverAgainst(
  chain: ChainConfig,
  client: PublicClient,
  base: Address,
  baseDecimals: number,
  quotes: Quote[],
): Promise<DiscoveredPool[]> {
  const candidates: { dex: DexDeployment; quote: Quote; fee?: number; pool: Promise<Address> }[] = [];
  for (const dex of chain.dexes) {
    for (const quote of quotes) {
      if (sameAddr(quote.address, base)) continue;
      if (dex.kind === "uniswap-v2") {
        candidates.push({
          dex,
          quote,
          pool: client.readContract({ address: dex.factory, abi: v2FactoryAbi, functionName: "getPair", args: [base, quote.address] }),
        });
      } else {
        for (const fee of V3_FEE_TIERS) {
          candidates.push({
            dex,
            quote,
            fee,
            pool: client.readContract({ address: dex.factory, abi: v3FactoryAbi, functionName: "getPool", args: [base, quote.address, fee] }),
          });
        }
      }
    }
  }
  const settled = await Promise.allSettled(candidates.map((c) => c.pool));
  const found = candidates
    .map((c, i) => ({ ...c, addr: settled[i]!.status === "fulfilled" ? (settled[i] as PromiseFulfilledResult<Address>).value : zeroAddress }))
    .filter((c) => c.addr !== zeroAddress);

  const pools = await Promise.allSettled(
    found.map(async (c): Promise<DiscoveredPool | null> => {
      const [t0, t1] = [base, c.quote.address].sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1)) as [Address, Address];
      const baseIs0 = sameAddr(t0, base);
      let baseAmt: bigint;
      let quoteAmt: bigint;
      let priceInQuote: number | null;
      if (c.dex.kind === "uniswap-v2") {
        const [r0, r1] = await client.readContract({ address: c.addr, abi: v2PairAbi, functionName: "getReserves" });
        baseAmt = baseIs0 ? r0 : r1;
        quoteAmt = baseIs0 ? r1 : r0;
        priceInQuote = v2Price(baseAmt, baseDecimals, quoteAmt, c.quote.decimals);
      } else {
        const [slot0, bBal, qBal] = await Promise.all([
          client.readContract({ address: c.addr, abi: v3PoolAbi, functionName: "slot0" }),
          client.readContract({ address: base, abi: erc20Abi, functionName: "balanceOf", args: [c.addr] }),
          client.readContract({ address: c.quote.address, abi: erc20Abi, functionName: "balanceOf", args: [c.addr] }),
        ]);
        baseAmt = bBal;
        quoteAmt = qBal;
        const d0 = baseIs0 ? baseDecimals : c.quote.decimals;
        const d1 = baseIs0 ? c.quote.decimals : baseDecimals;
        const p01 = v3PriceToken0InToken1(slot0[0], d0, d1);
        priceInQuote = p01 == null ? null : baseIs0 ? p01 : p01 === 0 ? null : 1 / p01;
      }
      const quoteF = toFloat(quoteAmt, c.quote.decimals);
      const baseF = toFloat(baseAmt, baseDecimals);
      // v2: both sides are equal in value by construction. v3: value both balances at spot.
      const liquidityInQuote = c.dex.kind === "uniswap-v2" ? quoteF * 2 : quoteF + (priceInQuote ?? 0) * baseF;
      const liquidityUsd = c.quote.usd != null ? liquidityInQuote * c.quote.usd : null;
      return {
        chainId: chain.id,
        dexId: c.dex.id,
        dexName: c.dex.name,
        kind: c.dex.kind,
        address: getAddress(c.addr),
        token0: t0,
        token1: t1,
        fee: c.fee,
        baseToken: base,
        quoteToken: c.quote.address,
        quoteSymbol: c.quote.symbol,
        baseAmount: baseAmt.toString(),
        quoteAmount: quoteAmt.toString(),
        priceInQuote,
        liquidityInQuote,
        liquidityUsd,
        priceUsd: priceInQuote != null && c.quote.usd != null ? priceInQuote * c.quote.usd : null,
      };
    }),
  );
  return pools
    .filter((p): p is PromiseFulfilledResult<DiscoveredPool | null> => p.status === "fulfilled")
    .map((p) => p.value)
    .filter((p): p is DiscoveredPool => p != null);
}

const stableQuotes = (chain: ChainConfig): Quote[] => chain.stablecoins.map((s) => ({ ...s, usd: 1 }));

/** USD price of the chain's native asset, derived from wrapped-native/stablecoin pools. */
export async function getNativeUsdPrice(chain: ChainConfig, client: PublicClient): Promise<Measured<number>> {
  if (!chain.features.dex || !chain.wrappedNative) return unavailable(`No verified DEX/wrapped-native configuration for ${chain.name}`);
  if (!chain.stablecoins.length) return unavailable(`No USD stablecoins registered for ${chain.name}`);
  const pools = await discoverAgainst(chain, client, chain.wrappedNative, chain.nativeCurrency.decimals, stableQuotes(chain));
  const best = pools.filter((p) => p.priceUsd != null).sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0))[0];
  if (!best || (best.liquidityUsd ?? 0) < MIN_PRICE_LIQUIDITY_USD) return unavailable("No sufficiently liquid native/USD pool found");
  return measured(best.priceUsd!, `${best.dexName} ${best.address}`);
}

export interface TokenMarket {
  pools: DiscoveredPool[];
  priceUsd: Measured<number>;
  nativeUsd: Measured<number>;
  bestPool: DiscoveredPool | null;
  totalLiquidityUsd: Measured<number>;
}

/**
 * Discover pools for `token` against wrapped native and registered stables on
 * every configured DEX, then derive a USD spot price from the deepest pool.
 */
export async function getTokenMarket(chain: ChainConfig, client: PublicClient, token: Address, decimals: number): Promise<TokenMarket> {
  if (!chain.features.dex || chain.dexes.length === 0) {
    const r = unavailable<number>(`DEX pricing is not configured for ${chain.name}`);
    return { pools: [], priceUsd: r, nativeUsd: r, bestPool: null, totalLiquidityUsd: r };
  }
  const nativeUsd = await getNativeUsdPrice(chain, client).catch(() => unavailable<number>("Native price lookup failed"));
  const quotes: Quote[] = [
    ...(chain.wrappedNative
      ? [{ address: chain.wrappedNative, symbol: `W${chain.nativeCurrency.symbol}`, decimals: chain.nativeCurrency.decimals, usd: nativeUsd.available ? nativeUsd.value : null }]
      : []),
    ...stableQuotes(chain),
  ];
  const pools = (await discoverAgainst(chain, client, token, decimals, quotes)).sort(
    (a, b) => (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1),
  );
  const bestPool = pools[0] ?? null;
  const totalUsd = pools.reduce((s, p) => s + (p.liquidityUsd ?? 0), 0);
  const anyUsd = pools.some((p) => p.liquidityUsd != null);

  let priceUsd: Measured<number>;
  if (chain.stablecoins.some((s) => sameAddr(s.address, token))) priceUsd = measured(1, "Registered USD stablecoin (assumed $1.00)");
  else if (chain.wrappedNative && sameAddr(chain.wrappedNative, token)) priceUsd = nativeUsd;
  else if (!bestPool) priceUsd = unavailable("No liquidity pool found on configured DEXes");
  else if (bestPool.priceUsd == null) priceUsd = unavailable("Pool found but quote asset has no USD reference");
  else if ((bestPool.liquidityUsd ?? 0) < MIN_PRICE_LIQUIDITY_USD)
    priceUsd = unavailable(`Deepest pool holds under $${MIN_PRICE_LIQUIDITY_USD.toLocaleString()} — price not reliable`);
  else priceUsd = measured(bestPool.priceUsd, `${bestPool.dexName} spot price, pool ${bestPool.address}`);

  return {
    pools,
    priceUsd,
    nativeUsd,
    bestPool,
    totalLiquidityUsd: anyUsd ? measured(totalUsd, "Sum of discovered pool values") : unavailable("No USD-referenced pools"),
  };
}
