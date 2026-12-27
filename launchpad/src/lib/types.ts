import type { Address, Hex } from "viem";
import type { Kind } from "./math";

export interface QuoteInfo { symbol: string; name: string; address: Address; target: string; native: boolean; mock: boolean; kind: "okb" | "xstock"; usdRate: number | null }
export interface PublicConfig {
  mode: "demo" | "chain"; chainId: number; chainName: string; rpcUrl: string; explorerUrl: string | null;
  gate: Address; factory: Address; tokenImpl: Address; router: Address; wokb: Address;
  verifierKind: "native-precompile" | "solidity" | "in-app"; verifier: Address; startBlock: number;
  quotes: QuoteInfo[]; aiEnabled: boolean; platformTaxBps: number;
}
export interface TokenSummary {
  address: Address; name: string; symbol: string; image: string | null; kind: Kind; creator: Address; quote: string; price: number; marketCap: number; volume24h: number;
  progressBps: number; graduated: boolean; graduatedAt: number | null; buyTaxBps: number; sellTaxBps: number; createdAt: number; holders: number; isExample: boolean;
}
export interface TokenState {
  market: Address; pair: Address; distributor: Address | null; target: string; raised: string; sold: string; poolQuote: string; poolToken: string;
  maxShares: number; dividendsPaid: string; creatorFeesOwed: string; creatorFeesTotal: string; liquidityBurned: string | null;
}
export interface Trade { id: string; trader: Address; side: "buy" | "sell"; phase: "sale" | "pool"; quoteAmount: string; tokenAmount: string; price: number; txHash: string; at: number }
export interface SafetyItem { id: string; label: string; detail: string; status: "confirmed" | "pending" | "note" | "attention" }
export interface TokenDetail extends TokenSummary {
  description: string; website: string | null; state: TokenState; permit: { id: string; txHash: string };
  trades: Trade[]; topHolders: { account: Address; balance: string; share: number; isCreator: boolean }[];
  series: { t: number; p: number }[]; updates: { id: string; body: string; at: number }[]; safety: SafetyItem[];
  dividendHistory: DividendEntry[];
}
export interface DividendEntry { id: string; kind: "distributed" | "claimed"; account: Address | null; amount: string; txHash: string; at: number }
export interface TermsJson {
  creator: Address; kind: number; name: string; symbol: string; metadataHash: Hex; quote: Address; target: string; buyTaxBps: number; sellTaxBps: number; maxSharesPerWallet: number; salt: Hex;
}
export interface PermitResponse { terms: TermsJson; permitId: Hex; expiresAt: number; signature: Hex; digest: Hex; publicKey: Hex; token: Address }
export interface Suggestion {
  name: string; symbol: string; description: string; launchType: Kind; quote: string; buyTaxPct: number; sellTaxPct: number; walletLimitShares: number;
  reasons: { naming: string; launchType: string; tax: string };
}
export interface AlertItem { id: string; token: Address; symbol: string; type: "progress" | "graduation" | "price_up" | "price_down"; threshold: number; status: "active" | "triggered"; at: number }
export interface NotificationItem { id: string; token: Address; message: string; read: boolean; at: number }
