import { defineChain, getAddress, isAddress, type Address, type Chain } from "viem";
import { ink as viemInk } from "viem/chains";
import { createConfig, http, injected } from "wagmi";

export const INK_CHAIN_ID = 57073;
export const LOCAL_CHAIN_ID = 31337;

const env = import.meta.env;
const chainId = Number(env.VITE_CHAIN_ID || INK_CHAIN_ID);
const rpcOverride: string | undefined = env.VITE_RPC_URL || undefined;

const local = defineChain({
  id: LOCAL_CHAIN_ID,
  name: "Local chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["http://127.0.0.1:8545"] } },
});

function pickChain(): Chain {
  const base: Chain | undefined =
    chainId === INK_CHAIN_ID ? viemInk : chainId === LOCAL_CHAIN_ID ? local : undefined;
  if (!base) throw new Error(`VITE_CHAIN_ID=${chainId} is not supported. Use 57073 (Ink) or 31337 (local).`);
  return rpcOverride ? { ...base, rpcUrls: { ...base.rpcUrls, default: { http: [rpcOverride] } } } : base;
}

export const chain = pickChain();
export const isLocal = chain.id === LOCAL_CHAIN_ID;

function address(value: unknown): Address | undefined {
  return typeof value === "string" && isAddress(value, { strict: false }) ? getAddress(value) : undefined;
}

const factory = address(env.VITE_FACTORY);
const router = address(env.VITE_ROUTER);
const lens = address(env.VITE_LENS);

/** Undefined until real addresses are configured. Pages must handle that; there is no fallback. */
export const deployment = factory && router && lens ? { factory, router, lens } : undefined;

/** Test tokens of the local chain, offered as suggestions in the token fields. */
export const localTokens: Address[] = isLocal
  ? String(env.VITE_LOCAL_TOKENS || "").split(",").map(address).filter((a): a is Address => !!a)
  : [];

export const wagmiConfig = createConfig({
  chains: [chain],
  connectors: [injected()],
  transports: { [chain.id]: http(chain.rpcUrls.default.http[0], { batch: true }) },
  pollingInterval: isLocal ? 1_000 : 4_000,
});

export function explorerUrl(kind: "tx" | "address", value: string): string | undefined {
  const base = chain.blockExplorers?.default.url;
  return base ? `${base.replace(/\/$/, "")}/${kind}/${value}` : undefined;
}
