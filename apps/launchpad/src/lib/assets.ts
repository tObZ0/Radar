import { zeroAddress, type Address } from "viem";

/**
 * Off-chain quote-asset registry. Mirrors (and is overridden by) the on-chain AssetRegistry.
 * An asset is only selectable when status === "verified" AND it has an address on the launch chain.
 * Nothing here is assumed to be native to Elysium — each entry records what still needs verification.
 */
export type AssetStatus = "verified" | "pending" | "research";
export type QuoteAsset = {
  symbol: string;
  name: string;
  address?: Address; // on Elysium testnet; zeroAddress = native gas token
  decimals: number;
  status: AssetStatus;
  source: string;
  checks: { deployment: boolean; liquidity: boolean; bridge: boolean; permission: boolean };
  note: string;
  hue: number;
};

export const QUOTE_ASSETS: QuoteAsset[] = [
  {
    symbol: "HYPE", name: "HYPE (native gas)", address: zeroAddress, decimals: 18, status: "verified",
    source: "Elysium testnet gas token", checks: { deployment: true, liquidity: true, bridge: true, permission: true },
    note: "Native currency of Elysium. Contributions are sent as msg.value.", hue: 160,
  },
  {
    symbol: "kHYPE", name: "Kinetiq Staked HYPE", decimals: 18, status: "pending",
    source: "Kinetiq (HyperEVM)", checks: { deployment: false, liquidity: false, bridge: false, permission: false },
    note: "Deployed on HyperEVM. Elysium deployment / canonical bridge address not yet confirmed.", hue: 190,
  },
  {
    symbol: "KNTQ", name: "Kinetiq Governance", decimals: 18, status: "pending",
    source: "Kinetiq", checks: { deployment: false, liquidity: false, bridge: false, permission: false },
    note: "Awaiting confirmed Elysium contract address and pool liquidity.", hue: 80,
  },
  {
    symbol: "USDC", name: "USD Coin", decimals: 6, status: "research",
    source: "Circle / bridged", checks: { deployment: false, liquidity: false, bridge: false, permission: false },
    note: "Requires canonical deployment or approved bridge on Elysium.", hue: 215,
  },
  {
    symbol: "xNVDA", name: "Tokenized NVIDIA exposure", decimals: 18, status: "research",
    source: "Tokenized-asset provider (TBD)", checks: { deployment: false, liquidity: false, bridge: false, permission: false },
    note: "Regulated asset: requires issuer permission and jurisdiction checks before use as a quote asset.", hue: 120,
  },
];

export const selectable = (a: QuoteAsset) => a.status === "verified" && a.address !== undefined;
export const assetBySymbol = (s: string) => QUOTE_ASSETS.find((a) => a.symbol === s);
export const assetByAddress = (addr: string) =>
  QUOTE_ASSETS.find((a) => a.address?.toLowerCase() === addr.toLowerCase());
