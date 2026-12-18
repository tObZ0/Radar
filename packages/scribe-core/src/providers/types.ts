/** Normalized shapes shared by every provider adapter. */

export type DataStatus = "live" | "unavailable" | "demo";

/** A value with provenance. `unavailable` is never rendered as zero. */
export type Measured<T> =
  | { status: "live"; value: T; source: string; fetchedAt: string }
  | { status: "unavailable"; reason: string; source?: string };

export const live = <T>(value: T, source: string): Measured<T> => ({ status: "live", value, source, fetchedAt: new Date().toISOString() });
export const unavailable = <T = never>(reason: string, source?: string): Measured<T> => ({ status: "unavailable", reason, source });

export type BlockSummary = {
  height: number;
  hash: string;
  time: number;
  txCount: number;
  size: number;
  weight: number;
  difficulty: number | null;
  totalFeesSats: number | null;
  medianFeeRate: number | null;
  feeRange: number[] | null;
  pool: string | null;
  rewardSats: number | null;
};

export type TxStatus = { confirmed: boolean; blockHeight: number | null; blockHash: string | null; blockTime: number | null };

export type NormalizedTx = {
  txid: string;
  version: number;
  locktime: number;
  size: number;
  weight: number;
  feeSats: number | null;
  status: TxStatus;
  vin: { txid: string; vout: number; isCoinbase: boolean; address: string | null; valueSats: number | null; witness: string[] }[];
  vout: { n: number; address: string | null; type: string; valueSats: number; scriptHex: string }[];
};

export type AddressSummary = {
  address: string;
  fundedSats: number;
  spentSats: number;
  balanceSats: number;
  txCount: number;
  mempoolBalanceDeltaSats: number;
};

export type AddressTx = { txid: string; status: TxStatus; deltaSats: number; feeSats: number | null };

export type FeeEstimates = { fastest: number; halfHour: number; hour: number; economy: number; minimum: number };
export type MempoolInfo = { count: number; vsize: number; totalFeeSats: number | null };
export type DifficultyAdjustment = { progressPercent: number; difficultyChange: number; remainingBlocks: number; estimatedRetargetDate: number; nextRetargetHeight: number; previousRetarget: number | null };
export type Hashrate = { currentHashrate: number; currentDifficulty: number };

/** Chain data source: block, transaction, address and mempool data. */
export interface ChainSource {
  readonly name: string;
  readonly capabilities: { addresses: boolean; mempool: boolean; blockExtras: boolean; hashrate: boolean; broadcast: boolean };
  tipHeight(): Promise<number>;
  blockHash(height: number): Promise<string>;
  rawBlock(hash: string): Promise<Uint8Array>;
  blockSummary(hash: string): Promise<BlockSummary>;
  recentBlocks(fromHeight?: number): Promise<BlockSummary[]>;
  tx(txid: string): Promise<NormalizedTx>;
  txHex(txid: string): Promise<string>;
  txStatus(txid: string): Promise<TxStatus>;
  address(addr: string): Promise<AddressSummary>;
  addressTxs(addr: string): Promise<AddressTx[]>;
  addressUtxos(addr: string): Promise<{ txid: string; vout: number; valueSats: number; confirmed: boolean }[]>;
  fees(): Promise<FeeEstimates>;
  mempool(): Promise<MempoolInfo>;
  recentMempoolTxs(): Promise<{ txid: string; feeSats: number; vsize: number; valueSats: number }[]>;
  difficultyAdjustment(): Promise<DifficultyAdjustment>;
  hashrate(): Promise<Hashrate>;
  broadcast(hex: string): Promise<string>;
}

/** Protocol index enrichment (values only a full Runes/Ordinals index can provide). */
export type RuneIndexInfo = {
  runeId: string;
  spacedName: string;
  mints: string | null;
  supply: string | null; // base units, total minted + premine
  burned: string | null;
  holders: number | null;
  mintable: boolean | null;
  source: string;
};
export type RuneHolder = { address: string; amount: string };
export type InscriptionIndexInfo = { id: string; number: number | null; address: string | null; sat: string | null; outputValue: number | null; source: string };

export interface ProtocolIndexer {
  readonly name: string;
  runeInfo(idOrName: string): Promise<RuneIndexInfo>;
  runeHolders(idOrName: string, limit?: number): Promise<RuneHolder[]>;
  inscription(idOrNumber: string): Promise<InscriptionIndexInfo>;
  /** Rune balances held by an address (treasury). */
  addressRunes(address: string): Promise<{ runeId: string; spacedName: string; amount: string; divisibility: number }[]>;
}
