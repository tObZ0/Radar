import type { ChainConfig } from "@radar/chains";
import { ProviderError } from "../errors";
import { BlockscoutProvider } from "./blockscout";
import { EtherscanV2Provider } from "./etherscan";
import type { ExplorerProvider } from "./types";

export * from "./types";
export { BlockscoutProvider, EtherscanV2Provider };

/** Ordered list of configured explorer providers for a chain (Blockscout first, keyless). */
export function explorerProviders(chain: ChainConfig, env: Record<string, string | undefined> = process.env): ExplorerProvider[] {
  const out: ExplorerProvider[] = [];
  for (const i of chain.indexing) {
    if (i.kind === "blockscout") out.push(new BlockscoutProvider(i.apiUrl, `blockscout:${chain.slug}`));
    if (i.kind === "etherscan-v2" && env.ETHERSCAN_API_KEY) out.push(new EtherscanV2Provider(chain.id, env.ETHERSCAN_API_KEY));
  }
  return out;
}

/**
 * Try each provider in order, returning the first success along with the
 * provider name. Aggregates errors when all fail.
 */
export async function withExplorer<T>(
  chain: ChainConfig,
  fn: (p: ExplorerProvider) => Promise<T>,
  env?: Record<string, string | undefined>,
): Promise<{ data: T; provider: string }> {
  const providers = explorerProviders(chain, env);
  if (!providers.length) {
    throw new ProviderError(
      "PROVIDER_NOT_CONFIGURED",
      `No explorer provider configured for ${chain.name}. Set ETHERSCAN_API_KEY or BLOCKSCOUT_API_${chain.slug.toUpperCase().replace(/-/g, "_")}.`,
    );
  }
  const errors: string[] = [];
  for (const p of providers) {
    try {
      return { data: await fn(p), provider: p.name };
    } catch (e) {
      errors.push(`${p.name}: ${(e as Error).message}`);
    }
  }
  throw new ProviderError("PROVIDER_ERROR", errors.join("; "));
}
