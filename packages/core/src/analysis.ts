import type { Address, PublicClient } from "viem";
import type { ChainConfig } from "@radar/chains";
import { measured, unavailable, type Measured, ProviderError } from "./errors";
import { getTokenMarket, type TokenMarket } from "./pricing";
import { BURN_ADDRESSES, getTokenMetadata, type TokenMetadata } from "./token";
import { withExplorer, type ContractInfo, type TokenHolder } from "./providers";
import { analyzeContract, type RiskReport } from "./risk";
import { toFloat } from "./units";

export interface HolderView extends TokenHolder {
  share: number;
  label?: "burn" | "liquidity-pool";
}

export interface TokenReport {
  chain: { id: number; slug: string; name: string };
  metadata: TokenMetadata;
  totalSupplyFormatted: number;
  market: Omit<TokenMarket, "pools"> & { pools: TokenMarket["pools"] };
  fdvUsd: Measured<number>;
  /** Circulating market cap needs a circulating-supply source; not inferred. */
  marketCapUsd: Measured<number>;
  holders: Measured<{ list: HolderView[]; count?: number; top10Share: number; provider: string }>;
  contract: Measured<ContractInfo & { provider: string }>;
  risk: Measured<RiskReport>;
  generatedAt: string;
}

const safe = async <T>(fn: () => Promise<T>, label: string): Promise<Measured<T>> => {
  try {
    return measured(await fn(), label);
  } catch (e) {
    return unavailable((e as Error).message);
  }
};

export async function analyzeToken(chain: ChainConfig, client: PublicClient, address: Address): Promise<TokenReport> {
  const metadata = await getTokenMetadata(chain, client, address);
  const supply = toFloat(metadata.totalSupply, metadata.decimals);

  const [market, holdersRes, contractRes] = await Promise.all([
    getTokenMarket(chain, client, address, metadata.decimals).catch(
      (e): TokenMarket => {
        const r = unavailable<number>(`Pricing failed: ${(e as Error).message.split("\n")[0]}`);
        return { pools: [], priceUsd: r, nativeUsd: r, bestPool: null, totalLiquidityUsd: r };
      },
    ),
    safe(() => withExplorer(chain, (p) => p.tokenHolders(address, 50)), "explorer"),
    safe(() => withExplorer(chain, (p) => p.contractInfo(address)), "explorer"),
  ]);

  const poolSet = new Set(market.pools.map((p) => p.address.toLowerCase()));
  const burnSet = new Set(BURN_ADDRESSES.map((a) => a.toLowerCase()));
  let holders: TokenReport["holders"];
  if (holdersRes.available) {
    const total = BigInt(metadata.totalSupply);
    const list: HolderView[] = holdersRes.value.data.holders.map((h) => ({
      ...h,
      share: total > 0n ? Number((BigInt(h.balance) * 1_000_000n) / total) / 1_000_000 : 0,
      label: burnSet.has(h.address.toLowerCase()) ? "burn" : poolSet.has(h.address.toLowerCase()) ? "liquidity-pool" : undefined,
    }));
    const top10Share = list.filter((h) => !h.label).slice(0, 10).reduce((s, h) => s + h.share, 0);
    holders = measured({ list, count: holdersRes.value.data.holderCount, top10Share, provider: holdersRes.value.provider }, holdersRes.value.provider);
  } else holders = unavailable(holdersRes.reason);

  const contract: TokenReport["contract"] = contractRes.available
    ? measured({ ...contractRes.value.data, provider: contractRes.value.provider }, contractRes.value.provider)
    : unavailable(contractRes.reason);

  const risk = await safe(
    () =>
      analyzeContract(chain, client, address, {
        verifiedAbi: contract.available ? contract.value.abi : undefined,
        holderShares: holders.available ? holders.value.list.map((h) => ({ address: h.address, share: h.share })) : undefined,
        excludedHolders: [...BURN_ADDRESSES, ...market.pools.map((p) => p.address)],
        liquidityUsd: chain.features.dex ? (market.totalLiquidityUsd.available ? market.totalLiquidityUsd.value : null) : undefined,
        goplus: process.env.GOPLUS_ENABLED !== "false" && chain.features.mainnet,
      }),
    "rpc",
  );

  return {
    chain: { id: chain.id, slug: chain.slug, name: chain.name },
    metadata,
    totalSupplyFormatted: supply,
    market,
    fdvUsd: market.priceUsd.available ? measured(market.priceUsd.value * supply, "price × total supply") : unavailable("Requires a reliable USD price"),
    marketCapUsd: unavailable("Circulating supply is not published onchain; RADAR does not estimate circulating market cap"),
    holders,
    contract,
    risk,
    generatedAt: new Date().toISOString(),
  };
}

export { ProviderError };
