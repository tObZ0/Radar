import { isAddress, type Address } from "viem";

const addr = (v: string | undefined): Address | undefined => (v && isAddress(v) ? (v as Address) : undefined);

export const LAUNCH_FACTORY = addr(process.env.NEXT_PUBLIC_LAUNCH_FACTORY);
export const ASSET_REGISTRY = addr(process.env.NEXT_PUBLIC_ASSET_REGISTRY);
export const COMMUNITY_INDEX = addr(process.env.NEXT_PUBLIC_COMMUNITY_INDEX);
export const STAKING_POOLS: Address[] = (process.env.NEXT_PUBLIC_STAKING_POOLS ?? "")
  .split(",").map((s) => s.trim()).filter((s): s is Address => isAddress(s));

/** Link to an independent audit report. Unset = contracts are UNAUDITED and the UI says so everywhere. */
export const AUDIT_REPORT_URL = process.env.NEXT_PUBLIC_AUDIT_REPORT_URL || undefined;
export const AUDITED = Boolean(AUDIT_REPORT_URL);

/** True when launchpad contracts are configured — otherwise the UI runs in labelled demo mode. */
export const LIVE = Boolean(LAUNCH_FACTORY);

export const erc20Abi = [
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "s", type: "address" }, { name: "a", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ name: "o", type: "address" }, { name: "s", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "name", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { type: "function", name: "totalSupply", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
] as const;
