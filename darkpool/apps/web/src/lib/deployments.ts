import type { Deployment } from "@darkpool/chain";
import { parseDeployment, ELYSIUM_TOKENS } from "@darkpool/chain";
import raw from "@/generated/deployments.json";

/** Deployments pinned at build time from contracts/deployments/*.json (never fetched from the API). */
const all: Record<number, Deployment> = Object.fromEntries(
  Object.entries(raw as Record<string, unknown>).map(([k, v]) => [Number(k), parseDeployment(v)]),
);

export function deploymentFor(chainId: number | undefined): Deployment | null {
  if (!chainId) return null;
  return all[chainId] ?? null;
}

export function deployedChainIds(): number[] {
  return Object.keys(all).map(Number);
}

/** Token metadata for the WHYPE/USDC market on a chain (canonical addresses on Elysium mainnet). */
export function marketTokens(chainId: number | undefined) {
  const d = deploymentFor(chainId);
  if (d) return { base: { address: d.whype, symbol: "WHYPE", decimals: 18 }, quote: { address: d.usdc, symbol: "USDC", decimals: 6 }, mock: d.mockTokens };
  if (chainId === 99901) return { base: ELYSIUM_TOKENS.WHYPE, quote: ELYSIUM_TOKENS.USDC, mock: false };
  return null;
}
