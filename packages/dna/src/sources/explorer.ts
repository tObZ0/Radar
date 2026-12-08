import { getChain } from "@radar/chains";
import { explorerProviders, ProviderError, type ExplorerProvider, type Page } from "@radar/core";
import type { Address } from "viem";
import type { Coverage, HistInternal, HistTokenTransfer, HistTx, NeighborSnapshot, NetworkContext, WalletHistory } from "../types";
import { lc } from "../util";
import { DEFAULT_MAX_PAGES, type FetchOptions, type HistorySource } from "./types";

type Stream = "txs" | "tokenTransfers" | "internal";

async function paginate<T>(fetchPage: (cursor?: string) => Promise<Page<T>>, maxPages: number, onPage?: (page: number, n: number) => void | Promise<void>) {
  const items: T[] = [];
  let cursor: string | undefined;
  let pages = 0;
  do {
    const r = await fetchPage(cursor);
    items.push(...r.items);
    pages++;
    await onPage?.(pages, items.length);
    cursor = r.nextCursor;
  } while (cursor && pages < maxPages);
  return { items, truncated: Boolean(cursor) };
}

/**
 * Wallet history from block-explorer APIs (Blockscout v2, then Etherscan V2
 * when ETHERSCAN_API_KEY is set). Each stream is paginated newest-first up to
 * `maxPages`; when a provider fails mid-stream the next provider restarts that
 * stream. Whatever could not be read is reported in `coverage`, never filled.
 */
export class ExplorerHistorySource implements HistorySource {
  readonly name = "explorer";
  constructor(private readonly env: Record<string, string | undefined> = process.env) {}

  supports(n: NetworkContext) {
    const c = getChain(n.chainId, this.env);
    return Boolean(c && explorerProviders(c, this.env).length);
  }

  private providers(n: NetworkContext): ExplorerProvider[] {
    const c = getChain(n.chainId, this.env);
    if (!c) throw new ProviderError("UNSUPPORTED", `Unsupported network ${n.slug}`);
    const ps = explorerProviders(c, this.env);
    if (!ps.length) throw new ProviderError("PROVIDER_NOT_CONFIGURED", `No history provider configured for ${n.name}. Set ETHERSCAN_API_KEY or BLOCKSCOUT_API_${n.slug.toUpperCase().replace(/-/g, "_")}.`);
    return ps;
  }

  async fetch(wallet: string, network: NetworkContext, opts: FetchOptions = {}): Promise<WalletHistory> {
    const providers = this.providers(network);
    const maxPages = opts.maxPages ?? DEFAULT_MAX_PAGES;
    const address = wallet as Address;
    const used = new Set<string>();
    const notes: string[] = [];

    const run = async <T>(stream: Stream, call: (p: ExplorerProvider) => ((cursor?: string) => Promise<Page<T>>) | null) => {
      const errors: string[] = [];
      for (const p of providers) {
        const fn = call(p);
        if (!fn) continue;
        try {
          const r = await paginate(fn, maxPages, (page, n) => opts.onProgress?.({ stream, page, items: n }));
          used.add(p.name);
          return { ...r, ok: true as const };
        } catch (e) {
          errors.push(`${p.name}: ${(e as Error).message}`);
        }
      }
      if (errors.length) throw new ProviderError("PROVIDER_ERROR", `${stream}: ${errors.join("; ")}`);
      return { items: [] as T[], truncated: false, ok: false as const };
    };

    // The three streams are independent: fetch them concurrently.
    const [txs, tts, internal] = await Promise.all([
      run("txs", (p) => (c) => p.txList(address, c, opts.pageSize ?? 100)),
      run("tokenTransfers", (p) => (c) => p.tokenTransfers(address, { cursor: c, limit: opts.pageSize ?? 100 })),
      run("internal", (p) => (p.internalTransfers ? (c) => p.internalTransfers!(address, c, opts.pageSize ?? 100) : null)).catch((e: Error) => {
        notes.push(`Internal transactions unavailable: ${e.message}`);
        return { items: [] as HistInternal[], truncated: false, ok: false as const };
      }),
    ]);
    if (!internal.ok) notes.push("No configured provider returned internal transactions.");

    const txItems: HistTx[] = txs.items.map((t) => ({ hash: lc(t.hash), blockNumber: t.blockNumber, timestamp: t.timestamp, from: lc(t.from), to: t.to ? lc(t.to) : null, value: t.value, status: t.status, method: t.method, fee: t.fee }));
    const ttItems: HistTokenTransfer[] = tts.items.map((t) => ({ hash: lc(t.hash), blockNumber: t.blockNumber, timestamp: t.timestamp, logIndex: t.logIndex, token: lc(t.token), symbol: t.tokenSymbol, name: t.tokenName, decimals: t.tokenDecimals, from: lc(t.from), to: lc(t.to), value: t.value }));
    const inItems: HistInternal[] = internal.items.map((t) => ({ ...t, hash: lc(t.hash), from: lc(t.from), to: lc(t.to) }));

    // When one stream was truncated, older items from other streams fall outside
    // the window where we have a complete picture. Trim everything to the
    // newest "oldest" timestamp so the analysed window is internally consistent.
    const truncatedStreams = [txs, tts, internal].filter((s) => s.truncated && s.items.length);
    let windowStart = 0;
    for (const s of truncatedStreams) windowStart = Math.max(windowStart, Math.min(...(s.items as { timestamp: number }[]).map((i) => i.timestamp)));
    const inWindow = <T extends { timestamp: number }>(xs: T[]) => (windowStart ? xs.filter((x) => x.timestamp >= windowStart) : xs);
    if (windowStart) notes.push(`History truncated at ${maxPages} pages per stream; analysis window starts ${new Date(windowStart * 1000).toISOString().slice(0, 10)}.`);

    const all = [...txItems, ...ttItems, ...inItems].map((x) => x.timestamp).filter(Boolean);
    const coverage: Coverage = {
      complete: !truncatedStreams.length,
      providers: [...used],
      fetchedAt: Math.floor(Date.now() / 1000),
      oldestTimestamp: windowStart || (all.length ? Math.min(...all) : null),
      newestTimestamp: all.length ? Math.max(...all) : null,
      truncated: { txs: txs.truncated, tokenTransfers: tts.truncated, internal: internal.truncated },
      internalUnavailable: !internal.ok,
      counts: { txs: txItems.length, tokenTransfers: ttItems.length, internal: inItems.length },
      notes,
    };
    return { wallet: lc(wallet), network, txs: inWindow(txItems), tokenTransfers: inWindow(ttItems), internalTransfers: inWindow(inItems), coverage };
  }

  async neighbor(address: string, network: NetworkContext): Promise<NeighborSnapshot> {
    const a = lc(address);
    try {
      const providers = this.providers(network);
      let funder: NeighborSnapshot["funder"] = null;
      const etherscanFirst = providers.find((p) => p.firstTx);
      const tts = await providers[0]!.tokenTransfers(address as Address, { limit: 100 });
      const txs = await providers[0]!.txList(address as Address, undefined, 100);
      if (etherscanFirst) {
        const f = await etherscanFirst.firstTx!(address as Address).catch(() => null);
        if (f && f.to && lc(f.to) === a) funder = { address: lc(f.from), hash: lc(f.hash), timestamp: f.timestamp };
      } else if (!txs.nextCursor) {
        const inbound = txs.items.filter((t) => t.to && lc(t.to) === a && t.value !== "0").sort((x, y) => x.timestamp - y.timestamp)[0];
        if (inbound) funder = { address: lc(inbound.from), hash: lc(inbound.hash), timestamp: inbound.timestamp };
      }
      const cps = new Set<string>();
      for (const t of txs.items) {
        const o = lc(t.from) === a ? t.to : t.from;
        if (o) cps.add(lc(o));
      }
      for (const t of tts.items) cps.add(lc(lc(t.from) === a ? t.to : t.from));
      return {
        address: a,
        funder,
        tokenReceipts: tts.items.filter((t) => lc(t.to) === a).map((t) => ({ token: lc(t.token), symbol: t.tokenSymbol, timestamp: t.timestamp, hash: lc(t.hash) })),
        counterparties: [...cps],
        isContract: null,
      };
    } catch (e) {
      return { address: a, funder: null, tokenReceipts: [], counterparties: [], isContract: null, error: (e as Error).message };
    }
  }
}
