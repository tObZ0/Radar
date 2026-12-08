import { ProviderError } from "@radar/core";
import type { Coverage, HistTokenTransfer, HistTx, NeighborSnapshot, NetworkContext, WalletHistory } from "../types";
import { lc } from "../util";
import { getJson, windowStartOf, type HttpOptions } from "./http";
import { DEFAULT_MAX_PAGES, type FetchOptions, type HistorySource } from "./types";

/** GoldRush (Covalent) chain names. Robinhood Chain is not listed until GoldRush documents support. */
export const GOLDRUSH_CHAINS: Record<number, string> = {
  1: "eth-mainnet",
  8453: "base-mainnet",
  42161: "arbitrum-mainnet",
  10: "optimism-mainnet",
  137: "matic-mainnet",
  56: "bsc-mainnet",
  43114: "avalanche-mainnet",
};

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

export interface GoldRushLogEvent {
  block_signed_at?: string;
  block_height?: number;
  tx_hash?: string;
  log_offset?: number;
  raw_log_topics?: string[] | null;
  raw_log_data?: string | null;
  sender_address?: string | null;
  sender_name?: string | null;
  sender_contract_ticker_symbol?: string | null;
  sender_contract_decimals?: number | null;
  decoded?: { name?: string; params?: { name: string; value: string | null }[] | null } | null;
}

export interface GoldRushTx {
  block_signed_at: string;
  block_height: number;
  tx_hash: string;
  successful: boolean | null;
  from_address: string;
  to_address: string | null;
  value: string | null;
  fees_paid?: string | null;
  log_events?: GoldRushLogEvent[] | null;
}

export interface GoldRushResponse {
  data: { items: GoldRushTx[] | null; links?: { prev: string | null; next: string | null } | null } | null;
  error: boolean;
  error_message?: string | null;
  error_code?: number | null;
}

const topicAddr = (t: string | undefined) => (t && t.length >= 42 ? lc("0x" + t.slice(-40)) : null);
const ts = (iso: string | undefined) => (iso ? Math.floor(Date.parse(iso) / 1000) : 0);

/** Normalise one GoldRush transaction into a HistTx plus the wallet's ERC-20 transfers. */
export function normaliseGoldRushTx(t: GoldRushTx, wallet: string): { tx: HistTx | null; transfers: HistTokenTransfer[] } {
  const w = lc(wallet);
  const timestamp = ts(t.block_signed_at);
  const hash = lc(t.tx_hash);
  const from = lc(t.from_address);
  const to = t.to_address ? lc(t.to_address) : null;
  const tx: HistTx | null =
    from === w || to === w
      ? { hash, blockNumber: t.block_height, timestamp, from, to, value: t.value ?? "0", status: t.successful === false ? "failed" : t.successful === true ? "success" : "unknown", fee: t.fees_paid ?? undefined }
      : null;
  const transfers: HistTokenTransfer[] = [];
  // Failed transactions emit no logs; skip any that a provider still lists.
  if (t.successful !== false) {
    for (const l of t.log_events ?? []) {
      const topics = l.raw_log_topics ?? [];
      // ERC-20 Transfer has 3 topics; ERC-721 Transfer has the token id as a 4th.
      if (lc(topics[0] ?? "") !== TRANSFER_TOPIC || topics.length !== 3 || !l.sender_address) continue;
      const lf = topicAddr(topics[1]);
      const lt = topicAddr(topics[2]);
      if (!lf || !lt || (lf !== w && lt !== w)) continue;
      let value: string | null = null;
      const decodedValue = l.decoded?.params?.find((p) => p.name === "value")?.value;
      if (decodedValue && /^\d+$/.test(decodedValue)) value = decodedValue;
      else if (l.raw_log_data && /^0x[0-9a-fA-F]+$/.test(l.raw_log_data)) value = BigInt(l.raw_log_data.slice(0, 66)).toString();
      if (value === null) continue;
      transfers.push({
        hash,
        blockNumber: l.block_height ?? t.block_height,
        timestamp: l.block_signed_at ? ts(l.block_signed_at) : timestamp,
        logIndex: l.log_offset,
        token: lc(l.sender_address),
        symbol: l.sender_contract_ticker_symbol?.slice(0, 32) ?? undefined,
        name: l.sender_name?.slice(0, 64) ?? undefined,
        decimals: typeof l.sender_contract_decimals === "number" ? l.sender_contract_decimals : undefined,
        from: lf,
        to: lt,
        value,
      });
    }
  }
  return { tx, transfers };
}

export interface GoldRushOptions {
  base?: string;
  http?: Partial<HttpOptions>;
}

/**
 * Wallet history from GoldRush (Covalent) `transactions_v3`, newest first,
 * following `links.prev` to older pages. ERC-20 transfers are read from the
 * Transfer logs included with each transaction. The endpoint does not return
 * internal (trace) transfers, so internal native value is reported as
 * unavailable rather than empty. Requires GOLDRUSH_API_KEY; consumes credits.
 */
export class GoldRushHistorySource implements HistorySource {
  readonly name = "goldrush";
  private readonly base: string;
  constructor(private readonly apiKey: string, private readonly opts: GoldRushOptions = {}) {
    this.base = (opts.base ?? "https://api.covalenthq.com").replace(/\/$/, "");
  }

  supports(n: NetworkContext) {
    return Boolean(GOLDRUSH_CHAINS[n.chainId]);
  }

  private chain(n: NetworkContext) {
    const c = GOLDRUSH_CHAINS[n.chainId];
    if (!c) throw new ProviderError("UNSUPPORTED", `GoldRush does not support ${n.name}`, "goldrush");
    return c;
  }

  private async get(url: string): Promise<GoldRushResponse["data"]> {
    // Only follow links on the configured host: the API key travels in a header.
    if (!url.startsWith(this.base + "/")) throw new ProviderError("PROVIDER_ERROR", "GoldRush returned a link to an unexpected host", "goldrush");
    const r = await getJson<GoldRushResponse>(url, { provider: "goldrush", headers: { authorization: `Bearer ${this.apiKey}` }, timeoutMs: 30_000, ...this.opts.http });
    if (!r) return null;
    if (r.error) throw new ProviderError("PROVIDER_ERROR", `goldrush: ${r.error_message ?? "error"}${r.error_code ? ` (${r.error_code})` : ""}`, "goldrush");
    return r.data;
  }

  private firstUrl(n: NetworkContext, address: string) {
    return `${this.base}/v1/${this.chain(n)}/address/${lc(address)}/transactions_v3/?quote-currency=USD&no-logs=false&with-safe=false`;
  }

  async fetch(wallet: string, network: NetworkContext, opts: FetchOptions = {}): Promise<WalletHistory> {
    const w = lc(wallet);
    const maxPages = opts.maxPages ?? DEFAULT_MAX_PAGES;
    const raw: GoldRushTx[] = [];
    let url: string | null = this.firstUrl(network, w);
    let pages = 0;
    while (url && pages < maxPages) {
      const d = await this.get(url);
      raw.push(...(d?.items ?? []));
      pages++;
      await opts.onProgress?.({ stream: "transactions", page: pages, items: raw.length });
      url = d?.links?.prev ?? null;
    }
    const truncated = Boolean(url);
    const seen = new Set<string>();
    const txs: HistTx[] = [];
    const tts: HistTokenTransfer[] = [];
    const ttSeen = new Set<string>();
    for (const t of raw) {
      const { tx, transfers } = normaliseGoldRushTx(t, w);
      if (tx && !seen.has(tx.hash)) {
        seen.add(tx.hash);
        txs.push(tx);
      }
      for (const x of transfers) {
        const k = `${x.hash}:${x.logIndex ?? `${x.token}:${x.from}:${x.to}:${x.value}`}`;
        if (ttSeen.has(k)) continue;
        ttSeen.add(k);
        tts.push(x);
      }
    }
    const windowStart = windowStartOf([{ truncated, timestamps: raw.map((t) => ts(t.block_signed_at)) }]);
    const keep = <T extends { timestamp: number }>(xs: T[]) => (windowStart ? xs.filter((x) => x.timestamp >= windowStart) : xs);
    const all = [...txs, ...tts].map((x) => x.timestamp).filter(Boolean);
    const notes = [
      "GoldRush transactions_v3 does not include internal (trace) transfers: native value received from contracts, such as swaps into ETH, is not visible.",
      "ERC-20 transfers are read from Transfer logs of the listed transactions; transfers in transactions GoldRush does not associate with the wallet are not seen.",
    ];
    if (truncated) notes.push(`History truncated at ${maxPages} pages; analysis window starts ${new Date(windowStart * 1000).toISOString().slice(0, 10)}.`);
    const coverage: Coverage = {
      complete: !truncated,
      providers: ["goldrush"],
      fetchedAt: Math.floor(Date.now() / 1000),
      oldestTimestamp: windowStart || (all.length ? Math.min(...all) : null),
      newestTimestamp: all.length ? Math.max(...all) : null,
      truncated: { txs: truncated, tokenTransfers: truncated, internal: false },
      internalUnavailable: true,
      counts: { txs: txs.length, tokenTransfers: tts.length, internal: 0 },
      notes,
    };
    return { wallet: w, network, txs: keep(txs), tokenTransfers: keep(tts), internalTransfers: [], coverage };
  }

  async neighbor(address: string, network: NetworkContext): Promise<NeighborSnapshot> {
    const a = lc(address);
    try {
      const d = await this.get(this.firstUrl(network, a));
      const items = d?.items ?? [];
      const norm = items.map((t) => normaliseGoldRushTx(t, a));
      let funder: NeighborSnapshot["funder"] = null;
      // The funder is only known when the first page reaches the start of history.
      if (!d?.links?.prev) {
        const first = norm
          .map((x) => x.tx)
          .filter((t): t is HistTx => Boolean(t && t.to === a && t.from !== a && t.value !== "0" && t.status !== "failed"))
          .sort((x, y) => x.timestamp - y.timestamp)[0];
        if (first) funder = { address: first.from, hash: first.hash, timestamp: first.timestamp };
      }
      const cps = new Set<string>();
      for (const { tx, transfers } of norm) {
        if (tx) {
          const o = tx.from === a ? tx.to : tx.from;
          if (o) cps.add(o);
        }
        for (const x of transfers) cps.add(x.from === a ? x.to : x.from);
      }
      cps.delete(a);
      return {
        address: a,
        funder,
        tokenReceipts: norm.flatMap((x) => x.transfers).filter((x) => x.to === a).map((x) => ({ token: x.token, symbol: x.symbol, timestamp: x.timestamp, hash: x.hash })),
        counterparties: [...cps],
        isContract: null,
      };
    } catch (e) {
      return { address: a, funder: null, tokenReceipts: [], counterparties: [], isContract: null, error: (e as Error).message };
    }
  }
}
