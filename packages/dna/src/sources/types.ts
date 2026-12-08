import type { NeighborSnapshot, NetworkContext, WalletHistory } from "../types";

export interface FetchOptions {
  /** Maximum pages per stream (txs, token transfers, internal). */
  maxPages?: number;
  pageSize?: number;
  onProgress?: (p: { stream: string; page: number; items: number }) => void | Promise<void>;
  signal?: AbortSignal;
}

/** Provider abstraction for raw wallet history. */
export interface HistorySource {
  readonly name: string;
  supports(network: NetworkContext): boolean;
  fetch(wallet: string, network: NetworkContext, opts?: FetchOptions): Promise<WalletHistory>;
  /** Light second-degree data for relationship inference. */
  neighbor(address: string, network: NetworkContext, subject: string): Promise<NeighborSnapshot>;
}

export const DEFAULT_MAX_PAGES = 20;
