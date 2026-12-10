/**
 * Static configuration. Public values are read from NEXT_PUBLIC_* env vars at build time.
 */
/**
 * Public site URL. Explicit env wins; on Vercel the production domain is exposed automatically;
 * locally it falls back to the dev server. Client code should prefer window.location.origin.
 */
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL}` : "") ||
  "http://localhost:3100";
/** Official Qseal account on X. */
export const X_HANDLE = "qseal_btc";
export const X_URL = `https://x.com/${X_HANDLE}`;

export const RPC_ENDPOINT = process.env.NEXT_PUBLIC_SOLANA_RPC || "https://api.mainnet-beta.solana.com";

/** $QSEAL platform token. Empty until launched; UI shows a "not yet live" state. */
export const QSEAL_MINT = process.env.NEXT_PUBLIC_QSEAL_MINT ?? "";

/** Pair asset. Locked to WBTC for v1 (Wrapped BTC via Wormhole Portal on Solana). */
export const PAIR = {
  symbol: "WBTC",
  name: "Wrapped Bitcoin (Portal)",
  mint: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
} as const;

export const PUMP_PROGRAM_ID = "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";
export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

export const pumpCoinUrl = (mint: string) => `https://pump.fun/coin/${mint}`;
export const solscanTxUrl = (sig: string) => `https://solscan.io/tx/${sig}`;
export const solscanTokenUrl = (mint: string) => `https://solscan.io/token/${mint}`;

export const LIMITS = {
  name: 32,
  symbol: 10,
  description: 400,
  imageBytes: 4 * 1024 * 1024,
} as const;
