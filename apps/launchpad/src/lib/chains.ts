import { defineChain, type Chain } from "viem";

/** Kinetiq Elysium testnet — HYPE gas, settles to HyperEVM testnet (998). */
export const elysiumTestnet = defineChain({
  id: 99801,
  name: "Elysium Testnet",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: [process.env.NEXT_PUBLIC_ELYSIUM_TESTNET_RPC || "https://testnet-rpc.elysium.kinetiq.xyz"] } },
  blockExplorers: process.env.NEXT_PUBLIC_ELYSIUM_TESTNET_EXPLORER
    ? { default: { name: "Explorer", url: process.env.NEXT_PUBLIC_ELYSIUM_TESTNET_EXPLORER } }
    : undefined,
  testnet: true,
});

/** Kinetiq Elysium mainnet — chain 99901, HYPE gas, settles to HyperEVM (999). Verified via eth_chainId. */
export const elysiumMainnet = defineChain({
  id: 99901,
  name: "Elysium",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: [process.env.NEXT_PUBLIC_ELYSIUM_RPC || "https://rpc.elysium.kinetiq.xyz"] } },
  blockExplorers: { default: { name: "Elysium Explorer", url: process.env.NEXT_PUBLIC_ELYSIUM_EXPLORER || "https://elysium.kinetiq.xyz/explorer" } },
});

export const hyperEvmTestnet = defineChain({
  id: 998,
  name: "HyperEVM Testnet",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.hyperliquid-testnet.xyz/evm"] } },
  testnet: true,
});

export const hyperEvm = defineChain({
  id: 999,
  name: "HyperEVM",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.hyperliquid.xyz/evm"] } },
  blockExplorers: { default: { name: "HyperEVMScan", url: "https://hyperevmscan.io" } },
});

export const SUPPORTED_CHAINS = [elysiumMainnet, elysiumTestnet, hyperEvmTestnet, hyperEvm] as const satisfies readonly [Chain, ...Chain[]];

/** The chain launchpad contracts target: NEXT_PUBLIC_LAUNCH_NETWORK=mainnet | testnet (default testnet). */
export const IS_MAINNET = process.env.NEXT_PUBLIC_LAUNCH_NETWORK === "mainnet";
export const LAUNCH_CHAIN = IS_MAINNET ? elysiumMainnet : elysiumTestnet;

export type NetworkOption = { id: number; name: string; note: string; enabled: boolean };
export const NETWORK_OPTIONS: NetworkOption[] = [
  { id: elysiumMainnet.id, name: "Elysium", note: IS_MAINNET ? "Launch network" : "Mainnet", enabled: true },
  { id: elysiumTestnet.id, name: "Elysium Testnet", note: IS_MAINNET ? "Testnet" : "Launch network", enabled: true },
  { id: hyperEvm.id, name: "HyperEVM", note: "Settlement layer", enabled: true },
  { id: hyperEvmTestnet.id, name: "HyperEVM Testnet", note: "Testnet settlement", enabled: true },
];

export function explorerTx(hash: string) {
  const u = LAUNCH_CHAIN.blockExplorers?.default.url;
  return u ? `${u}/tx/${hash}` : undefined;
}
export function explorerAddr(addr: string) {
  const u = LAUNCH_CHAIN.blockExplorers?.default.url;
  return u ? `${u}/address/${addr}` : undefined;
}
