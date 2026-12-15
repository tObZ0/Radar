import { PublicKey } from "@solana/web3.js";

export type Cluster = "mainnet-beta" | "devnet";

export const CLUSTER: Cluster = process.env.NEXT_PUBLIC_SOLANA_CLUSTER === "devnet" ? "devnet" : "mainnet-beta";

/**
 * Mainnet default: PublicNode, a free RPC that accepts browser requests (Solana's own public endpoint
 * refuses them with 403). A dedicated RPC (Helius, Triton, …) is still recommended for heavy traffic.
 */
export const RPC_URL =
  process.env.NEXT_PUBLIC_SOLANA_RPC || (CLUSTER === "devnet" ? "https://api.devnet.solana.com" : "https://solana-rpc.publicnode.com");

const USDC: Record<Cluster, string> = {
  "mainnet-beta": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  devnet: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
};
export const USDC_MINT = new PublicKey(process.env.NEXT_PUBLIC_USDC_MINT || USDC[CLUSTER]);

export const explorerTx = (sig: string) => `https://solscan.io/tx/${sig}${CLUSTER === "devnet" ? "?cluster=devnet" : ""}`;
export const explorerAccount = (a: string) => `https://solscan.io/account/${a}${CLUSTER === "devnet" ? "?cluster=devnet" : ""}`;

// ---------- Base (Ethereum L2) ----------
/** Base mainnet by default; a local test node can stand in via NEXT_PUBLIC_BASE_RPC + NEXT_PUBLIC_BASE_CHAIN_ID. */
export const BASE_CHAIN_ID = Number(process.env.NEXT_PUBLIC_BASE_CHAIN_ID || 8453);
export const BASE_RPC_URL = process.env.NEXT_PUBLIC_BASE_RPC || "https://mainnet.base.org";
/** Native USDC on Base (issued by Circle). */
export const BASE_USDC = (process.env.NEXT_PUBLIC_BASE_USDC || "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913") as `0x${string}`;
export const baseExplorerTx = (hash: string) => `https://basescan.org/tx/${hash}`;

// ---------- Bitcoin ----------
/** Mainnet by default; NEXT_PUBLIC_BTC_NETWORK=signet|testnet for test coins. */
export const BTC_NET: "mainnet" | "testnet" | "signet" =
  process.env.NEXT_PUBLIC_BTC_NETWORK === "signet" ? "signet" : process.env.NEXT_PUBLIC_BTC_NETWORK === "testnet" ? "testnet" : "mainnet";
const MEMPOOL = `https://mempool.space${BTC_NET === "mainnet" ? "" : "/" + (BTC_NET === "testnet" ? "testnet4" : BTC_NET)}`;
/** Any Esplora API (mempool.space, blockstream.info, or your own). */
export const BTC_API = process.env.NEXT_PUBLIC_BTC_API || `${MEMPOOL}/api`;
export const btcExplorerTx = (txid: string) => `${MEMPOOL}/tx/${txid}`;
export const btcExplorerAddress = (a: string) => `${MEMPOOL}/address/${a}`;
