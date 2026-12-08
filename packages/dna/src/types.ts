/**
 * Wallet DNA engine types.
 *
 * Raw blockchain data (WalletHistory) is kept separate from everything derived
 * from it (ClassifiedTx, Trade, Position, metrics, scores...). Every derived
 * number is either computed from raw data or is explicitly `null` with a
 * reason. `null` never means zero.
 */

export const ENGINE_VERSION = "1.1.0";

export interface NetworkContext {
  chainId: number;
  slug: string;
  name: string;
  nativeSymbol: string;
  /** lowercase */
  wrappedNative?: string;
  stablecoins: { address: string; symbol: string; decimals: number }[];
  explorerUrl: string;
  /** Synthetic data network. Profiles on it are never presented as live data. */
  demo?: boolean;
}

/* ───────────────────────────── Raw history (provider output, normalised) */

export interface HistTx {
  hash: string;
  blockNumber: number;
  timestamp: number;
  from: string;
  to: string | null;
  /** wei, decimal string */
  value: string;
  status: "success" | "failed" | "unknown";
  method?: string;
  /** wei, decimal string */
  fee?: string;
}

export interface HistTokenTransfer {
  hash: string;
  blockNumber: number;
  timestamp: number;
  logIndex?: number;
  token: string;
  symbol?: string;
  name?: string;
  decimals?: number;
  from: string;
  to: string;
  /** raw integer units */
  value: string;
}

export interface HistInternal {
  hash: string;
  blockNumber: number;
  timestamp: number;
  from: string;
  to: string;
  value: string;
}

/**
 * A quote-asset payout made inside a transaction the wallet sent, to an
 * address other than the wallet (e.g. a bot or router paying sale proceeds to
 * a collector). Found by per-transaction lookups; see routed.ts.
 */
export interface HistPayout {
  hash: string;
  to: string;
  /** "native" or a lowercase token address (wrapped native or stablecoin) */
  asset: string;
  symbol?: string;
  decimals: number;
  /** raw integer units */
  value: string;
}

export interface Coverage {
  /** True when every stream was read to its end. */
  complete: boolean;
  providers: string[];
  fetchedAt: number;
  oldestTimestamp: number | null;
  newestTimestamp: number | null;
  truncated: { txs: boolean; tokenTransfers: boolean; internal: boolean };
  /** Internal transfer stream unsupported by every configured provider. */
  internalUnavailable?: boolean;
  counts: { txs: number; tokenTransfers: number; internal: number };
  notes: string[];
}

export interface WalletHistory {
  /** lowercase */
  wallet: string;
  network: NetworkContext;
  txs: HistTx[];
  tokenTransfers: HistTokenTransfer[];
  internalTransfers: HistInternal[];
  /** Proceeds paid to other addresses in sells the wallet sent. Absent = not looked up. */
  payouts?: HistPayout[];
  coverage: Coverage;
}

/* ───────────────────────────── Classification */

export type AssetKind = "native" | "wrapped-native" | "stable" | "token";

export interface AssetRef {
  /** lowercase address, or "native" */
  address: string;
  symbol: string;
  name?: string;
  decimals: number;
  kind: AssetKind;
}

export interface AssetDelta {
  asset: AssetRef;
  /** Signed, decimal-normalised. Positive = received by the wallet. */
  amount: number;
}

export type TxCategory =
  | "swap"
  | "transfer_in"
  | "transfer_out"
  | "wrap"
  | "unwrap"
  | "mint"
  | "deposit"
  | "withdraw"
  | "bridge_out"
  | "contract_call"
  | "failed";

export interface ClassifiedTx {
  hash: string;
  timestamp: number;
  blockNumber: number;
  category: TxCategory;
  /** The wallet signed the transaction (it is tx.from). Unknown for txs the wallet did not send. */
  initiatedByWallet: boolean;
  deltas: AssetDelta[];
  /** Addresses on the other side of the wallet's legs (lowercase). */
  counterparties: string[];
  method?: string;
  feeNative: number | null;
}

export interface Swap {
  hash: string;
  timestamp: number;
  blockNumber: number;
  sold: AssetDelta[]; // positive amounts
  bought: AssetDelta[]; // positive amounts
  /** Set when the proceeds went to another address instead of the wallet (largest recipient). */
  proceedsTo?: string;
}

/* ───────────────────────────── Trades & positions */

export type PriceBasis = "stable-leg" | "native-leg" | "market-price" | "counter-leg";

export interface Trade {
  id: string;
  hash: string;
  timestamp: number;
  side: "buy" | "sell";
  token: AssetRef;
  amount: number;
  counterAsset: AssetRef;
  counterAmount: number;
  /** USD value of the trade at execution. null = could not be priced. */
  usdValue: number | null;
  /** USD per token at execution. */
  priceUsd: number | null;
  priceBasis: PriceBasis | null;
  priceSource: string | null;
  positionId: string;
  /** Sells only: realised PnL of the matched lots. null if any matched lot had unknown cost. */
  realizedPnlUsd: number | null;
  /** Sells only: quantity-weighted holding time of matched lots. */
  holdingSeconds: number | null;
  /** Sells only: quantity sold that had no matching lot in the reconstructed history. */
  unmatchedAmount: number;
  /** Sells only: the proceeds were paid to this address, not to the wallet. */
  proceedsTo?: string;
}

export type ExitStyle = "single" | "gradual" | "partial" | "transfer" | "open";

export interface Position {
  id: string;
  token: AssetRef;
  openedAt: number;
  closedAt: number | null;
  status: "open" | "closed";
  buys: number;
  sells: number;
  /** Total bought quantity (tokens). */
  boughtAmount: number;
  soldAmount: number;
  /** Received by plain transfer (no cost basis). */
  transferredInAmount: number;
  transferredOutAmount: number;
  remainingAmount: number;
  /** FIFO cost of the remaining lots; null if any remaining lot has unknown cost. */
  remainingCostUsd: number | null;
  costUsd: number | null;
  proceedsUsd: number | null;
  avgEntryPriceUsd: number | null;
  avgExitPriceUsd: number | null;
  realizedPnlUsd: number | null;
  /** realised PnL / cost of the sold quantity */
  realizedRoi: number | null;
  /** Estimate: remaining quantity × current price − remaining cost. */
  unrealizedPnlUsd: number | null;
  currentPriceUsd: number | null;
  /** Quantity-weighted holding time of the sold lots. */
  avgHoldingSeconds: number | null;
  /** Hours between first and last buy. */
  accumulationSpanHours: number;
  accumulated: boolean;
  exitStyle: ExitStyle;
  entryTxs: string[];
  exitTxs: string[];
  /** Fraction of position quantity with known cost basis (0–1). */
  costCoverage: number;
}

/* ───────────────────────────── Evidence & scoring */

export interface EvidenceRef {
  hash: string;
  timestamp: number;
  label: string;
  token?: string;
}

export interface MetricValue {
  key: string;
  label: string;
  /** null = unavailable (see reason) */
  value: number | null;
  unit?: "usd" | "pct" | "ratio" | "seconds" | "count" | "days" | "hours" | "score" | "per-week" | "per-day";
  reason?: string;
}

export type Confidence = "low" | "medium" | "high" | "insufficient";

export interface ScoreComponent {
  key: string;
  label: string;
  /** Normalised sub-score 0–100, or null when unavailable. */
  value: number | null;
  weight: number;
  raw: string;
}

export interface Score {
  key: ScoreKey;
  label: string;
  /** 0–100; null when there is not enough data to score. */
  value: number | null;
  confidence: Confidence;
  /** Fraction of components with data, 0–1. */
  coverage: number;
  sampleSize: number;
  explanation: string;
  method: string;
  components: ScoreComponent[];
  evidence: EvidenceRef[];
}

export type ScoreKey = "consistency" | "earlyEntry" | "discipline" | "profitability" | "accumulation" | "activity";

export type LabelKey =
  | "early-accumulator"
  | "momentum-trader"
  | "swing-trader"
  | "long-term-holder"
  | "high-frequency-trader"
  | "smart-money-candidate"
  | "opportunistic-trader"
  | "consistent-seller"
  | "low-activity";

export interface LabelCriterion {
  metric: string;
  value: number | null;
  op: ">=" | "<=" | "between";
  threshold: number | [number, number];
  passed: boolean;
  display: string;
  /** Human-readable requirement, e.g. "≥ 55%". */
  thresholdDisplay?: string;
}

export interface Classification {
  key: LabelKey;
  label: string;
  confidence: Confidence;
  rationale: string;
  criteria: LabelCriterion[];
  evidence: EvidenceRef[];
}

export type BehaviorKey =
  | "entryTiming"
  | "exitTiming"
  | "accumulation"
  | "holding"
  | "sizing"
  | "consistency"
  | "risk"
  | "activityChange";

export interface BehaviorFinding {
  key: BehaviorKey;
  title: string;
  /** Short verdict, e.g. "Gradual distributor" */
  verdict: string;
  summary: string;
  metrics: MetricValue[];
  evidence: EvidenceRef[];
  confidence: Confidence;
}

/* ───────────────────────────── Early entry */

export interface EntryAnalysis {
  positionId: string;
  token: AssetRef;
  hash: string;
  timestamp: number;
  entryPriceUsd: number | null;
  /** Seconds between the token's first recorded market price and the entry. */
  tokenAgeAtEntrySeconds: number | null;
  /** Price change before entry over 7d (momentum detection). */
  preEntryChange7d: number | null;
  change1d: number | null;
  change7d: number | null;
  change30d: number | null;
  /** Subsequent change in traded volume; null unless the market source supports it. */
  volumeChange7d: number | null;
  early: boolean;
  hit: boolean;
}

export interface EarlyEntryReport {
  entries: EntryAnalysis[];
  evaluated: number;
  earlyEntries: number;
  hits: number;
  hitRate: number | null;
  medianTokenAgeDays: number | null;
  medianChange30d: number | null;
  volumeDataAvailable: boolean;
  criteria: { earlyWindowDays: number; hitThreshold: number; horizonDays: number };
}

/* ───────────────────────────── Relationships */

export type RelationSignalType =
  | "direct-transfer"
  | "funding-source"
  | "funded-by-wallet"
  | "sale-proceeds-recipient"
  | "shared-funder"
  | "common-counterparties"
  | "timing-similarity"
  | "shared-tokens";

export interface RelationSignal {
  type: RelationSignalType;
  /** observed = seen in the wallet's own transactions; inferred = derived from patterns */
  basis: "observed" | "inferred";
  strength: number; // 0–1
  description: string;
  evidence: EvidenceRef[];
}

export interface GraphNode {
  id: string; // lowercase address
  kind: "subject" | "counterparty" | "funder" | "related";
  label?: string;
  txCount: number;
  volumeUsd: number | null;
  firstSeen: number | null;
  lastSeen: number | null;
  /** Second-degree data was fetched for this node. */
  expanded: boolean;
}

export interface GraphEdge {
  source: string;
  target: string;
  basis: "observed" | "inferred";
  strength: number;
  signals: RelationSignal[];
  inCount: number;
  outCount: number;
  inUsd: number | null;
  outUsd: number | null;
}

export interface RelationshipGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  funder: { address: string; hash: string; timestamp: number } | null;
  notes: string[];
}

/** Light second-degree data for a counterparty (bounded fan-out). */
export interface NeighborSnapshot {
  address: string;
  funder: { address: string; hash: string; timestamp: number } | null;
  /** Token buys observed in the neighbour's recent transfers: token → timestamps */
  tokenReceipts: { token: string; symbol?: string; timestamp: number; hash: string }[];
  counterparties: string[];
  isContract: boolean | null;
  error?: string;
}

/* ───────────────────────────── Prices */

export interface PricePoint {
  usd: number;
  source: string;
  timestamp: number;
}

export interface PriceRequest {
  /** lowercase token address or "native" */
  asset: string;
  timestamp: number;
}

export interface PriceSource {
  readonly name: string;
  historical(reqs: PriceRequest[], network: NetworkContext): Promise<Map<string, PricePoint>>;
  current(assets: string[], network: NetworkContext): Promise<Map<string, PricePoint>>;
  /** Timestamp of the earliest recorded price for each asset, when supported. */
  firstRecorded?(assets: string[], network: NetworkContext): Promise<Map<string, number>>;
  /** Ratio of traded volume in the 7 days after `timestamp` vs the 7 days before; when supported. */
  volumeChange?(reqs: PriceRequest[], network: NetworkContext): Promise<Map<string, number>>;
}

/* ───────────────────────────── Profile */

export interface ActivityPoint {
  period: string; // YYYY-MM or YYYY-MM-DD
  txs: number;
  swaps: number;
  buys: number;
  sells: number;
  buyUsd: number;
  sellUsd: number;
}

export interface WalletMetrics {
  firstSeen: number | null;
  firstSeenIsLowerBound: boolean;
  lastActive: number | null;
  totalTxs: number;
  walletSentTxs: number;
  activeDays: number;
  swaps: number;
  buys: number;
  sells: number;
  tokensTraded: number;
  realizedPnlUsd: MetricValue;
  unrealizedPnlUsd: MetricValue;
  winRate: MetricValue;
  avgHoldingSeconds: MetricValue;
  medianHoldingSeconds: MetricValue;
  tradesPerWeek: MetricValue;
  medianBuyUsd: MetricValue;
  totalBuyUsd: MetricValue;
  totalSellUsd: MetricValue;
  profitFactor: MetricValue;
  concentrationHhi: MetricValue;
  topTokenShare: MetricValue;
  closedPositions: number;
  openPositions: number;
  pricedTradeShare: number;
  holdingBuckets: { bucket: string; count: number; minSeconds: number; maxSeconds: number | null }[];
  hourOfDay: number[];
  monthly: ActivityPoint[];
  daily: ActivityPoint[];
}

/** Deposits into and withdrawals from receipt-token contracts (lending, vaults, staking, LP tokens) and probable bridge transfers. */
export interface DefiActivity {
  deposits: number;
  withdrawals: number;
  /** Deposits of two or more assets for one receipt token (liquidity provision). */
  liquidityAdds: number;
  liquidityRemoves: number;
  /** Outbound transfers through methods named like bridge deposits. Probable, not verified. */
  bridgeOut: number;
  protocols: {
    /** Receipt token contract (lowercase). */
    contract: string;
    receipt: string;
    kind: "liquidity" | "single-asset";
    deposits: number;
    withdrawals: number;
    assets: string[];
    firstAt: number;
    lastAt: number;
    evidence: EvidenceRef[];
  }[];
  bridges: { method: string; count: number; lastAt: number; evidence: EvidenceRef[] }[];
}

export interface DataQuality {
  coverage: Coverage;
  pricedTradeShare: number;
  unmatchedSells: number;
  unknownDecimalsTokens: string[];
  warnings: string[];
}

export interface DnaProfile {
  engineVersion: string;
  wallet: string;
  network: NetworkContext;
  generatedAt: number;
  dataMode: "live" | "demo";
  priceSource: string;
  metrics: WalletMetrics;
  /** Absent on profiles built before DeFi detection. */
  defi?: DefiActivity;
  scores: Record<ScoreKey, Score>;
  classifications: Classification[];
  behavior: BehaviorFinding[];
  early: EarlyEntryReport;
  positions: Position[];
  trades: Trade[];
  relationships: RelationshipGraph;
  summary: string[];
  quality: DataQuality;
  /** Recent classified activity (most recent first, capped) for the feed. */
  recentActivity: ClassifiedTx[];
}
