import { zeroAddress, type Address } from "viem";
import { LAUNCH_CHAIN, elysiumMainnet, elysiumTestnet } from "./chains";

/**
 * Off-chain quote-asset registry, mirrored by the on-chain AssetRegistry (the contract is the real gate).
 * Bridged addresses were verified on Elysium mainnet by asking the canonical L2GatewayRouter
 * (0x61EbbC3A29f1970aF2Ce862bA9c5364832E14d17) for calculateL2TokenAddress(<HyperEVM token>) and
 * checking the deployed token's l1Address() points back to the HyperEVM original.
 */
export type AssetStatus = "verified" | "pending" | "research";
export type QuoteAsset = {
  symbol: string;
  name: string;
  addresses: Partial<Record<number, Address>>; // zeroAddress = native gas token
  l1?: Address; // HyperEVM origin for bridged assets
  decimals: number;
  status: AssetStatus;
  source: string;
  checks: { deployment: boolean; liquidity: boolean; bridge: boolean; permission: boolean };
  note: string;
  hue: number;
};

const M = elysiumMainnet.id, T = elysiumTestnet.id;

export const QUOTE_ASSETS: QuoteAsset[] = [
  {
    symbol: "HYPE", name: "HYPE (native gas)", addresses: { [M]: zeroAddress, [T]: zeroAddress }, decimals: 18, status: "verified",
    source: "Elysium native currency", checks: { deployment: true, liquidity: true, bridge: true, permission: true },
    note: "Native currency of Elysium. Contributions are sent as msg.value.", hue: 160,
  },
  {
    symbol: "kHYPE", name: "Kinetiq Staked HYPE", addresses: { [M]: "0x248888D396A546A69A188f3Deb476964e581E9d0" },
    l1: "0xfD739d4e423301CE9385c1fb8850539D657C296D", decimals: 18, status: "verified",
    source: "Canonical bridge from HyperEVM", checks: { deployment: true, liquidity: false, bridge: true, permission: false },
    note: "Canonical bridged kHYPE on Elysium mainnet. No verified DEX yet, so liquidity is locked rather than pooled.", hue: 190,
  },
  {
    symbol: "KNTQ", name: "Kinetiq Governance", addresses: { [M]: "0xe45a355d9e9cAd2aD85F2d03E3eE3102A036acF0" },
    l1: "0x000000000000780555bD0BCA3791f89f9542c2d6", decimals: 18, status: "verified",
    source: "Canonical bridge from HyperEVM", checks: { deployment: true, liquidity: false, bridge: true, permission: false },
    note: "Canonical bridged KNTQ on Elysium mainnet. Beware look-alike tokens; only this address is accepted.", hue: 80,
  },
  {
    symbol: "USDC", name: "USD Coin (bridged)", addresses: { [M]: "0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65" },
    l1: "0xb88339CB7199b77E23DB6E890353E22632Ba630f", decimals: 6, status: "verified",
    source: "Canonical bridge from HyperEVM USDC", checks: { deployment: true, liquidity: false, bridge: true, permission: false },
    note: "Bridged USDC, not Circle-native on Elysium. Carries bridge risk and issuer blacklist risk.", hue: 215,
  },
  {
    symbol: "xNVDA", name: "Tokenized NVIDIA exposure", addresses: {}, decimals: 18, status: "research",
    source: "Tokenized-asset provider (TBD)", checks: { deployment: false, liquidity: false, bridge: false, permission: false },
    note: "No issuer deployment on Elysium found. Requires issuer permission and jurisdiction checks.", hue: 120,
  },
];

export const addressOf = (a: QuoteAsset, chainId: number = LAUNCH_CHAIN.id) => a.addresses[chainId];
export const selectable = (a: QuoteAsset) => a.status === "verified" && addressOf(a) !== undefined;
export const assetBySymbol = (s: string) => QUOTE_ASSETS.find((a) => a.symbol === s);
export const assetByAddress = (addr: string) =>
  QUOTE_ASSETS.find((a) => addressOf(a)?.toLowerCase() === addr.toLowerCase());
