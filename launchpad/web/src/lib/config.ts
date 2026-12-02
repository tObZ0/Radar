import type { Address } from "viem";
import { ELYSIUM_CHAIN_ID, ELYSIUM_RPC_URL, elysiumChain } from "@nocturne/sdk";

export interface Deployment {
  chainId: number;
  startBlock: number;
  launchpad: Address;
  pools: Address[];
  verifier: Address;
  deployer: Address;
}

function parseDeployment(raw: string | undefined): Deployment | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as Deployment;
    return d.launchpad && Array.isArray(d.pools) ? d : null;
  } catch {
    return null;
  }
}

export const APP_NAME = "Nocturne";
export const X_URL = "https://x.com/launch_nocturne";

export const config = {
  rpcUrl: process.env.NEXT_PUBLIC_RPC_URL || ELYSIUM_RPC_URL,
  relayerUrl: (process.env.NEXT_PUBLIC_RELAYER_URL || "").replace(/\/$/, ""),
  explorerUrl: (process.env.NEXT_PUBLIC_EXPLORER_URL || "").replace(/\/$/, ""),
  deployment: parseDeployment(process.env.NEXT_PUBLIC_DEPLOYMENT),
  chainId: ELYSIUM_CHAIN_ID,
};

export const chain = elysiumChain({ rpcUrl: config.rpcUrl, explorerUrl: config.explorerUrl || undefined });

export function txUrl(hash: string) {
  return config.explorerUrl ? `${config.explorerUrl}/tx/${hash}` : null;
}
export function addressUrl(a: string) {
  return config.explorerUrl ? `${config.explorerUrl}/address/${a}` : null;
}
