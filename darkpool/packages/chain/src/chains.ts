import { defineChain, type Address } from "viem";

/**
 * Kinetiq Elysium: Arbitrum Orbit L2 settling to HyperEVM. Values verified 2026-12-01
 * against https://elysium.kinetiq.xyz/docs and live `eth_chainId` (see docs/01-ELYSIUM-RESEARCH.md).
 * NOT the unrelated "Elysium" chain with ids 1338/1339.
 */
export const elysium = defineChain({
  id: 99901,
  name: "Elysium",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.elysium.kinetiq.xyz"] } },
  blockExplorers: { default: { name: "Elysium Explorer", url: "https://elysium.kinetiq.xyz/explorer" } },
  contracts: { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" } },
});

export const elysiumTestnet = defineChain({
  id: 99801,
  name: "Elysium Testnet",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: ["https://testnet-rpc.elysium.kinetiq.xyz"] } },
  blockExplorers: { default: { name: "Elysium Testnet Explorer", url: "https://elysium.kinetiq.xyz/testnet-explorer" } },
  contracts: { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" } }, // code verified on 99801
  testnet: true,
});

/** Local anvil for development. Everything on it is DEV-MOCK. */
export const localDev = defineChain({
  id: 31337,
  name: "Local (DEV-MOCK)",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } },
  testnet: true,
});

export const SUPPORTED_CHAINS = [elysium, elysiumTestnet, localDev] as const;
export type SupportedChainId = (typeof SUPPORTED_CHAINS)[number]["id"];

export type NetworkStatus = "LIVE-MAINNET" | "LIVE-TESTNET" | "DEV-MOCK";
export function networkStatus(chainId: number): NetworkStatus {
  if (chainId === 99901) return "LIVE-MAINNET";
  if (chainId === 99801) return "LIVE-TESTNET";
  return "DEV-MOCK";
}

/** Canonical Elysium mainnet tokens (official contract-addresses page; look-alikes exist). */
export const ELYSIUM_TOKENS = {
  WHYPE: { address: "0xbA876237B0F021A6c6D852d6c26E107997cC5E81" as Address, symbol: "WHYPE", decimals: 18 },
  USDC: { address: "0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65" as Address, symbol: "USDC", decimals: 6 },
} as const;

/** Elysium testnet tokens, resolved on-chain through the official testnet gateway router (2026-12-01). */
export const ELYSIUM_TESTNET_TOKENS = {
  WHYPE: { address: "0xCD57F65c2B0e5881CFC2E609F7CD53b746E1F234" as Address, symbol: "WHYPE", decimals: 18 },
  USDC: { address: "0x7D29d8047B905000459c0E80c34a26CeedcB47b2" as Address, symbol: "USDC", decimals: 6 },
} as const;
