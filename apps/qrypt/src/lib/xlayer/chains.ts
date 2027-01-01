import { defineChain } from "viem";

/** Comma-separated override, or the public defaults. Values are public: they ship to the browser. */
const urls = (value: string | undefined, fallback: string[]): [string, ...string[]] => {
  const list = (value ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return (list.length > 0 ? list : fallback) as [string, ...string[]];
};

export const TESTNET_RPC_URLS = urls(process.env.NEXT_PUBLIC_XLAYER_TESTNET_RPC_URLS, [
  "https://testrpc.xlayer.tech/terigon",
  "https://xlayertestrpc.okx.com/terigon",
]);
export const MAINNET_RPC_URLS = urls(process.env.NEXT_PUBLIC_XLAYER_MAINNET_RPC_URLS, [
  "https://rpc.xlayer.tech",
  "https://xlayerrpc.okx.com",
]);

export const xlayerTestnet = defineChain({
  id: 1952,
  name: "X Layer Testnet",
  nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: { default: { http: TESTNET_RPC_URLS } },
  blockExplorers: { default: { name: "OKX Explorer", url: "https://www.okx.com/web3/explorer/xlayer-test" } },
  testnet: true,
});

export const xlayerMainnet = defineChain({
  id: 196,
  name: "X Layer Mainnet",
  nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: { default: { http: MAINNET_RPC_URLS } },
  blockExplorers: { default: { name: "OKX Explorer", url: "https://www.okx.com/web3/explorer/xlayer" } },
});

/**
 * Mainnet is probed and reported, but never offered for verification: the precompiles answered
 * correctly when tested on 2027-01-01, yet OKX's announcement (2026-12-14) says "testnet only".
 * Change this only once OKX documents mainnet support.
 */
export const MAINNET_PQC_ENABLED = false;

export const explorerTx = (hash: string) => `${xlayerTestnet.blockExplorers.default.url}/tx/${hash}`;
export const explorerAddress = (address: string) => `${xlayerTestnet.blockExplorers.default.url}/address/${address}`;
