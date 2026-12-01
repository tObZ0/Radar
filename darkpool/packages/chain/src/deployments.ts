import type { Address, Hex } from "viem";

/** Shape written by contracts/script/Deploy.s.sol to contracts/deployments/<chainId>.json. */
export interface Deployment {
  chainId: number;
  deployedAtBlock: number;
  mockTokens: boolean;
  whype: Address;
  usdc: Address;
  registry: Address;
  vault: Address;
  settlement: Address;
  marketWhypeUsdc: Hex;
}

export function parseDeployment(json: unknown): Deployment {
  const d = json as Record<string, unknown>;
  for (const k of ["whype", "usdc", "registry", "vault", "settlement", "marketWhypeUsdc"]) {
    if (typeof d[k] !== "string" || !(d[k] as string).startsWith("0x")) throw new Error(`deployment: missing ${k}`);
  }
  return {
    chainId: Number(d.chainId),
    deployedAtBlock: Number(d.deployedAtBlock ?? 0),
    mockTokens: Boolean(d.mockTokens),
    whype: d.whype as Address,
    usdc: d.usdc as Address,
    registry: d.registry as Address,
    vault: d.vault as Address,
    settlement: d.settlement as Address,
    marketWhypeUsdc: d.marketWhypeUsdc as Hex,
  };
}
