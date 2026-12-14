/** API response types, derived from the server query functions with JSON serialization applied. */
import type * as I from "@rune/intel";

export type Jsonify<T> = T extends Date
  ? string
  : T extends bigint
    ? string
    : T extends (infer U)[]
      ? Jsonify<U>[]
      : T extends Map<unknown, unknown>
        ? Record<string, unknown>
        : T extends object
          ? { [K in keyof T]: Jsonify<T[K]> }
          : T;
type R<F extends (...a: never[]) => unknown> = Jsonify<Awaited<ReturnType<F>>>;

export type RuneSummary = Jsonify<I.RuneSummary>;
export type ActivityItem = Jsonify<I.ActivityItem>;
export type RuneList = R<typeof I.listRunes>;
export type RuneDetail = R<typeof I.getRune>;
export type Holders = R<typeof I.runeHolders>;
export type Activity = R<typeof I.runeActivity>;
export type Series = R<typeof I.activitySeries>;
export type Overview = R<typeof I.overview> & {
  series: Series;
  trending: R<typeof I.trending>;
  movers: R<typeof I.movers>;
  whales: R<typeof I.largestTransfers>;
  etchings: R<typeof I.latestEtchings>;
  unusual: R<typeof I.unusualActivity>;
};
export type Etchings = R<typeof I.latestEtchings>;
export type TxDetail = R<typeof I.txDetail>;
export type WalletProfile = R<typeof I.walletProfile>;
export type WalletActivity = R<typeof I.walletActivity>;
export type NetFlows = R<typeof I.netFlows>;
export type Whales = R<typeof I.largestTransfers>;
export type DistChange = R<typeof I.distributionChange>;
export type SmartMoney = { hours: number; runeId: string | null; early: R<typeof I.smartMoney>; accumulating: NetFlows; distributing: NetFlows; whales: Whales };
export type RuneFlows = { hours: number; accumulating: NetFlows; distributing: NetFlows; whales: Whales; change: DistChange };
export type FlowGraph = R<typeof I.flowGraph>;
export type Compare = { runes: R<typeof I.compareRunes> };
export type SearchResult = R<typeof I.search>[number];
export type VerifiedAnswer = I.VerifiedAnswer;

export interface Status {
  now: string;
  index: { network: string; mode: string; startHeight: number; height: number; hash: string | null; time: string | null; runeCount: number; source: string | null; lastError: string | null; blocks: number } | null;
  chainTip: number | null;
  lagBlocks: number | null;
  blockAgeSec: number | null;
  worker: { ok: boolean; lastBeat: string; beatAgeSec: number; startedAt: string; lastIndexError: string | null; jobs: Record<string, { lastRun: string | null; lastError: string | null; runs: number }> } | null;
  providers: { provider: string; ok: boolean; latencyMs: number; detail: string | null; checkedAt: string }[];
  btcUsd: { usd: number; at: string; source: string } | null;
  ai: { configured: boolean };
}

export interface Me {
  user: { id: string; email: string; displayName: string | null; preferences: { dashboard?: { widgets: string[] }; webhookUrl?: string | null; telegramChatId?: string | null }; createdAt: string } | null;
}
export type Blocks = { blocks: Jsonify<I.RecentBlock>[] };
