import { defineChain, isAddress, type Address } from "viem";

const CHAINS = {
  4663: { name: "Robinhood Chain", rpc: "https://rpc.mainnet.chain.robinhood.com", explorer: "https://explorer.mainnet.chain.robinhood.com", testnet: false },
  46630: { name: "Robinhood Chain Testnet", rpc: "https://rpc.testnet.chain.robinhood.com", explorer: "https://explorer.testnet.chain.robinhood.com", testnet: true },
  31337: { name: "Local devnet", rpc: "http://127.0.0.1:8545", explorer: "", testnet: true },
} as const;

const requested = Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? "31337");
const chainId: number = requested in CHAINS ? requested : 31337;
const base = CHAINS[chainId as keyof typeof CHAINS];

export const chain = defineChain({
  id: chainId,
  name: base.name,
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [process.env.NEXT_PUBLIC_RPC_URL || base.rpc] } },
  blockExplorers: base.explorer ? { default: { name: "Explorer", url: base.explorer } } : undefined,
  testnet: base.testnet,
});

const addr = (v: string | undefined): Address | undefined => (v && isAddress(v) ? (v as Address) : undefined);

export const contracts = {
  launchpad: addr(process.env.NEXT_PUBLIC_LAUNCHPAD),
  vault: addr(process.env.NEXT_PUBLIC_VAULT),
  registry: addr(process.env.NEXT_PUBLIC_REGISTRY),
};

export const deployed = Boolean(contracts.launchpad && contracts.vault);

/** Zcash network the payout desk pays on: mainnet everywhere except testnet/devnet builds. */
export const zcashNetwork: "main" | "test" = process.env.NEXT_PUBLIC_ZCASH_NETWORK === "test" || (base.testnet && process.env.NEXT_PUBLIC_ZCASH_NETWORK !== "main") ? "test" : "main";

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://stockpott.xyz";
export const PITCH = "Launch a token. Fill its pot. Loyal holders get ZEC, paid privately.";

export function explorerLink(kind: "address" | "tx", value: string): string | undefined {
  const url = chain.blockExplorers?.default.url;
  return url ? `${url}/${kind}/${value}` : undefined;
}
