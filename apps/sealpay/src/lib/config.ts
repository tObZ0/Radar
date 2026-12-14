import { PublicKey } from "@solana/web3.js";

export type Cluster = "mainnet-beta" | "devnet";

export const CLUSTER: Cluster = process.env.NEXT_PUBLIC_SOLANA_CLUSTER === "devnet" ? "devnet" : "mainnet-beta";

/** A dedicated RPC (Helius, Triton, …) is strongly recommended in production; the public one is rate-limited. */
export const RPC_URL =
  process.env.NEXT_PUBLIC_SOLANA_RPC || (CLUSTER === "devnet" ? "https://api.devnet.solana.com" : "https://api.mainnet-beta.solana.com");

const USDC: Record<Cluster, string> = {
  "mainnet-beta": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  devnet: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
};
export const USDC_MINT = new PublicKey(process.env.NEXT_PUBLIC_USDC_MINT || USDC[CLUSTER]);

export const explorerTx = (sig: string) => `https://solscan.io/tx/${sig}${CLUSTER === "devnet" ? "?cluster=devnet" : ""}`;
export const explorerAccount = (a: string) => `https://solscan.io/account/${a}${CLUSTER === "devnet" ? "?cluster=devnet" : ""}`;
