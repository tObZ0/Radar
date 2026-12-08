import { ProviderError } from "@radar/core";
import type { Coverage, HistInternal, HistTokenTransfer, HistTx, NeighborSnapshot, NetworkContext, WalletHistory } from "../types";
import { lc } from "../util";
import { getJson, unitsToWei, windowStartOf, type HttpOptions } from "./http";
import { DEFAULT_MAX_PAGES, type FetchOptions, type HistorySource } from "./types";

/** Moralis `chain` parameter values. Robinhood Chain is not listed until Moralis documents support. */
export const MORALIS_CHAINS: Record<number, string> = {
  1: "eth",
  8453: "base",
  42161: "arbitrum",
  10: "optimism",
  137: "polygon",
  56: "bsc",
  43114: "avalanche",
};

export interface MoralisErc20Transfer {
  address: string;
  token_name?: string | null;
  token_symbol?: string | null;
  token_decimals?: string | number | null;
  from_address: string;
  to_address: string | null;
  log_index?: number | string | null;
  value: string;
  possible_spam?: boolean;
}

export interface MoralisNativeTransfer {
  from_address: string;
  to_address: string | null;
  value: string;
  internal_transaction?: boolean;
}

export interface MoralisInternalTx {
  from: string;
  to: string | null;
  value: string;
  type?: string;
}

export interface MoralisHistoryItem {
  hash: string;
  from_address: string;
  to_address: string | null;
  value: string;
  receipt_status?: string | null;
  block_timestamp: string;
  block_number: string;
  transaction_fee?: string | null;
  method_label?: string | null;
  category?: string | null;
  erc20_transfers?: MoralisErc20Transfer[] | null;
  native_transfers?: MoralisNativeTransfer[] | null;
  internal_transactions?: MoralisInternalTx[] | null;
}

export interface MoralisHistoryResponse {
  cursor?: string | null;
  page?: number;
  page_size?: number;
  result: MoralisHistoryItem[];
}

const toInt = (s: string | number | null | undefined) => {
  const n = typeof s === "number" ? s : s ? Number(s) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/** Normalise one Moralis wallet-history entry. Moralis' own `category`/`summary` are deliberately ignored. */
export function normaliseMoralisItem(t: MoralisHistoryItem, wallet: string): { tx: HistTx | null; transfers: HistTokenTransfer[]; internal: HistInternal[] } {
  const w = lc(wallet);
  const timestamp = Math.floor(Date.parse(t.block_timestamp) / 1000);
  const blockNumber = Number(t.block_number);
  const hash = lc(t.hash);
  const from = lc(t.from_address);
  const to = t.to_address ? lc(t.to_address) : null;
  const status = t.receipt_status === "1" ? "success" : t.receipt_status === "0" ? "failed" : "unknown";
  const tx: HistTx | null = from === w || to === w ? { hash, blockNumber, timestamp, from, to, value: t.value || "0", status, method: t.method_label ?? undefined, fee: unitsToWei(t.transaction_fee) } : null;
  const transfers: HistTokenTransfer[] = [];
  for (const e of t.erc20_transfers ?? []) {
    if (!e.to_address || !/^\d+$/.test(e.value)) continue;
    const ef = lc(e.from_address);
    const et = lc(e.to_address);
    if (ef !== w && et !== w) continue;
    transfers.push({ hash, blockNumber, timestamp, logIndex: toInt(e.log_index), token: lc(e.address), symbol: e.token_symbol?.slice(0, 32) ?? undefined, name: e.token_name?.slice(0, 64) ?? undefined, decimals: toInt(e.token_decimals), from: ef, to: et, value: e.value });
  }
  const internal: HistInternal[] = [];
  const seen = new Set<string>();
  const addInternal = (f: string, tt: string | null, v: string) => {
    if (!tt || !/^\d+$/.test(v) || v === "0") return;
    const a = lc(f);
    const b = lc(tt);
    if (a !== w && b !== w) return;
    const k = `${a}:${b}:${v}`;
    if (seen.has(k)) return;
    seen.add(k);
    internal.push({ hash, blockNumber, timestamp, from: a, to: b, value: v });
  };
  if (t.internal_transactions?.length) {
    for (const i of t.internal_transactions) if (!i.type || i.type.toUpperCase() === "CALL") addInternal(i.from, i.to, i.value);
  } else {
    for (const n of t.native_transfers ?? []) if (n.internal_transaction) addInternal(n.from_address, n.to_address, n.value);
  }
  // A failed transaction moves no tokens or internal value, whatever is listed.
  return status === "failed" ? { tx, transfers: [], internal: [] } : { tx, transfers, internal };
}

export interface MoralisOptions {
  base?: string;
  pageSize?: number;
  http?: Partial<HttpOptions>;
}

/**
 * Wallet history from Moralis `wallets/{address}/history` (newest first,
 * cursor pagination). Native, ERC-20 and internal transfers are normalised
 * from the raw fields; Moralis' decoded categories and summaries are not used
 * for PnL, which Wallet DNA computes itself. Requires MORALIS_API_KEY.
 */
export class MoralisHistorySource implements HistorySource {
  readonly name = "moralis";
  private readonly base: string;
  constructor(private readonly apiKey: string, private readonly opts: MoralisOptions = {}) {
    this.base = (opts.base ?? "https://deep-index.moralis.io/api/v2.2").replace(/\/$/, "");
  }

  supports(n: NetworkContext) {
    return Boolean(MORALIS_CHAINS[n.chainId]);
  }

  private async page(n: NetworkContext, address: string, params: { cursor?: string; order?: "ASC" | "DESC"; limit?: number }): Promise<MoralisHistoryResponse> {
    const chain = MORALIS_CHAINS[n.chainId];
    if (!chain) throw new ProviderError("UNSUPPORTED", `Moralis does not support ${n.name}`, "moralis");
    const q = new URLSearchParams({ chain, order: params.order ?? "DESC", limit: String(params.limit ?? this.opts.pageSize ?? 100), include_internal_transactions: "true" });
    if (params.cursor) q.set("cursor", params.cursor);
    const r = await getJson<MoralisHistoryResponse>(`${this.base}/wallets/${lc(address)}/history?${q}`, { provider: "moralis", headers: { "x-api-key": this.apiKey }, timeoutMs: 30_000, ...this.opts.http });
    return r ?? { result: [] };
  }

  async fetch(wallet: string, network: NetworkContext, opts: FetchOptions = {}): Promise<WalletHistory> {
    const w = lc(wallet);
    const maxPages = opts.maxPages ?? DEFAULT_MAX_PAGES;
    const raw: MoralisHistoryItem[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const r = await this.page(network, w, { cursor });
      raw.push(...(r.result ?? []));
      pages++;
      await opts.onProgress?.({ stream: "history", page: pages, items: raw.length });
      cursor = r.cursor || undefined;
    } while (cursor && pages < maxPages);
    const truncated = Boolean(cursor);
    const txs: HistTx[] = [];
    const tts: HistTokenTransfer[] = [];
    const internal: HistInternal[] = [];
    const seen = new Set<string>();
    let sawInternalField = false;
    for (const t of raw) {
      if (seen.has(lc(t.hash))) continue;
      seen.add(lc(t.hash));
      if (t.internal_transactions || t.native_transfers) sawInternalField = true;
      const r = normaliseMoralisItem(t, w);
      if (r.tx) txs.push(r.tx);
      tts.push(...r.transfers);
      internal.push(...r.internal);
    }
    const windowStart = windowStartOf([{ truncated, timestamps: raw.map((t) => Math.floor(Date.parse(t.block_timestamp) / 1000)) }]);
    const keep = <T extends { timestamp: number }>(xs: T[]) => (windowStart ? xs.filter((x) => x.timestamp >= windowStart) : xs);
    const all = [...txs, ...tts, ...internal].map((x) => x.timestamp).filter(Boolean);
    const notes = ["Moralis-decoded categories and summaries are not used: Wallet DNA classifies transactions and computes PnL itself from the raw transfers."];
    const internalUnavailable = raw.length > 0 && !sawInternalField;
    if (internalUnavailable) notes.push("Moralis returned no native or internal transfer fields; internal transfers are unavailable.");
    if (truncated) notes.push(`History truncated at ${maxPages} pages; analysis window starts ${new Date(windowStart * 1000).toISOString().slice(0, 10)}.`);
    const coverage: Coverage = {
      complete: !truncated,
      providers: ["moralis"],
      fetchedAt: Math.floor(Date.now() / 1000),
      oldestTimestamp: windowStart || (all.length ? Math.min(...all) : null),
      newestTimestamp: all.length ? Math.max(...all) : null,
      truncated: { txs: truncated, tokenTransfers: truncated, internal: truncated },
      internalUnavailable,
      counts: { txs: txs.length, tokenTransfers: tts.length, internal: internal.length },
      notes,
    };
    return { wallet: w, network, txs: keep(txs), tokenTransfers: keep(tts), internalTransfers: keep(internal), coverage };
  }

  async neighbor(address: string, network: NetworkContext): Promise<NeighborSnapshot> {
    const a = lc(address);
    try {
      const [first, recent] = await Promise.all([this.page(network, a, { order: "ASC", limit: 25 }), this.page(network, a, { order: "DESC", limit: 100 })]);
      const norm = [...first.result, ...recent.result].map((t) => normaliseMoralisItem(t, a));
      let funder: NeighborSnapshot["funder"] = null;
      for (const t of first.result) {
        const n = normaliseMoralisItem(t, a);
        const inbound = n.tx && n.tx.to === a && n.tx.from !== a && n.tx.value !== "0" && n.tx.status !== "failed" ? { from: n.tx.from } : n.internal.find((i) => i.to === a);
        if (inbound) {
          funder = { address: inbound.from, hash: lc(t.hash), timestamp: Math.floor(Date.parse(t.block_timestamp) / 1000) };
          break;
        }
      }
      const cps = new Set<string>();
      const receipts = new Map<string, NeighborSnapshot["tokenReceipts"][number]>();
      for (const { tx, transfers } of norm) {
        if (tx) {
          const o = tx.from === a ? tx.to : tx.from;
          if (o) cps.add(o);
        }
        for (const x of transfers) {
          cps.add(x.from === a ? x.to : x.from);
          if (x.to === a) receipts.set(`${x.hash}:${x.token}:${x.logIndex ?? x.value}`, { token: x.token, symbol: x.symbol, timestamp: x.timestamp, hash: x.hash });
        }
      }
      cps.delete(a);
      return { address: a, funder, tokenReceipts: [...receipts.values()], counterparties: [...cps], isContract: null };
    } catch (e) {
      return { address: a, funder: null, tokenReceipts: [], counterparties: [], isContract: null, error: (e as Error).message };
    }
  }
}
