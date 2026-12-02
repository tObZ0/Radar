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

export const SUPPORTED_CHAINS = [elysiumTestnet, hyperEvmTestnet, hyperEvm] as const satisfies readonly [Chain, ...Chain[]];

/** The chain launchpad contracts target. Mainnet stays off until audited and chain params are confirmed. */
export const LAUNCH_CHAIN = elysiumTestnet;

export type NetworkOption = { id: number; name: string; note: string; enabled: boolean };
export const NETWORK_OPTIONS: NetworkOption[] = [
  { id: elysiumTestnet.id, name: "Elysium Testnet", note: "Launch network", enabled: true },
  { id: hyperEvmTestnet.id, name: "HyperEVM Testnet", note: "Settlement layer", enabled: true },
  { id: hyperEvm.id, name: "HyperEVM", note: "Read-only", enabled: true },
  { id: 0, name: "Elysium Mainnet", note: "Not yet published", enabled: false },
];

export function explorerTx(hash: string) {
  const u = elysiumTestnet.blockExplorers?.default.url;
  return u ? `${u}/tx/${hash}` : undefined;
}
export function explorerAddr(addr: string) {
  const u = elysiumTestnet.blockExplorers?.default.url;
  return u ? `${u}/address/${addr}` : undefined;
}
