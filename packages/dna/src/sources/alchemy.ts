import { ProviderError } from "@radar/core";
import type { Coverage, HistInternal, HistTokenTransfer, HistTx, NeighborSnapshot, NetworkContext, WalletHistory } from "../types";
import { lc } from "../util";
import { DEFAULT_MAX_PAGES, type FetchOptions, type HistorySource } from "./types";

/** Alchemy network subdomains. Robinhood Chain is not listed until Alchemy documents support. */
export const ALCHEMY_NETWORKS: Record<number, string> = {
  1: "eth-mainnet",
  8453: "base-mainnet",
  42161: "arb-mainnet",
  10: "opt-mainnet",
  137: "polygon-mainnet",
  56: "bnb-mainnet",
  43114: "avax-mainnet",
};

interface AlchemyTransfer {
  hash: string;
  blockNum: string;
  from: string;
  to: string | null;
  category: "external" | "internal" | "erc20" | "erc721" | "erc1155" | "specialnft";
  asset: string | null;
  uniqueId?: string;
  rawContract: { value: string | null; address: string | null; decimal: string | null };
  metadata?: { blockTimestamp?: string };
}

interface AlchemyResult {
  transfers: AlchemyTransfer[];
  pageKey?: string;
}

const hexToDec = (h: string | null | undefined) => (h ? BigInt(h).toString() : "0");

/**
 * Wallet history via Alchemy's `alchemy_getAssetTransfers` (external,
 * internal and ERC-20 transfers in one indexed API). Requires ALCHEMY_API_KEY.
 * Limitations: zero-value contract calls and failed transactions are not
 * returned, so transaction counts can be lower than an explorer's, and fees
 * are not included.
 */
export class AlchemyHistorySource implements HistorySource {
  readonly name = "alchemy";
  constructor(private readonly apiKey: string, private readonly baseUrl?: (network: string) => string) {}

  supports(n: NetworkContext) {
    return Boolean(ALCHEMY_NETWORKS[n.chainId]);
  }

  private url(n: NetworkContext) {
    const sub = ALCHEMY_NETWORKS[n.chainId];
    if (!sub) throw new ProviderError("UNSUPPORTED", `Alchemy does not support ${n.name}`);
    // The key is sent in the Authorization header, never in the URL (URLs end up in logs).
    return this.baseUrl ? this.baseUrl(sub) : `https://${sub}.g.alchemy.com/v2`;
  }

  private async page(n: NetworkContext, params: Record<string, unknown>): Promise<AlchemyResult> {
    const url = this.url(n);
    const body = { id: 1, jsonrpc: "2.0", method: "alchemy_getAssetTransfers", params: [params] };
    // fetchJson is GET-only; do a POST with the same retry semantics.
    let last: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15_000);
      try {
        const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` }, body: JSON.stringify(body), signal: ctrl.signal });
        if (res.status === 429 || res.status >= 500) throw new ProviderError(res.status === 429 ? "RATE_LIMITED" : "PROVIDER_ERROR", `alchemy returned ${res.status}`, "alchemy");
        if (!res.ok) throw new ProviderError("PROVIDER_ERROR", `alchemy returned ${res.status}`, "alchemy");
        const j = (await res.json()) as { result?: AlchemyResult; error?: { message: string } };
        if (j.error) throw new ProviderError("PROVIDER_ERROR", `alchemy: ${j.error.message}`, "alchemy");
        return j.result ?? { transfers: [] };
      } catch (e) {
        last = e;
        if (e instanceof ProviderError && e.code === "PROVIDER_ERROR" && !/returned 5/.test(e.message)) throw e;
        await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
      } finally {
        clearTimeout(timer);
      }
    }
    throw last instanceof Error ? last : new ProviderError("PROVIDER_ERROR", "alchemy failed", "alchemy");
  }

  private async all(n: NetworkContext, dir: "fromAddress" | "toAddress", wallet: string, opts: FetchOptions) {
    const out: AlchemyTransfer[] = [];
    let pageKey: string | undefined;
    let pages = 0;
    do {
      const r = await this.page(n, {
        [dir]: wallet,
        category: ["external", "internal", "erc20"],
        withMetadata: true,
        excludeZeroValue: false,
        order: "desc",
        maxCount: "0x3e8",
        ...(pageKey ? { pageKey } : {}),
      });
      out.push(...r.transfers);
      pageKey = r.pageKey;
      pages++;
      await opts.onProgress?.({ stream: dir === "fromAddress" ? "outgoing" : "incoming", page: pages, items: out.length });
    } while (pageKey && pages < (opts.maxPages ?? DEFAULT_MAX_PAGES));
    return { items: out, truncated: Boolean(pageKey) };
  }

  async fetch(wallet: string, network: NetworkContext, opts: FetchOptions = {}): Promise<WalletHistory> {
    const w = lc(wallet);
    const [out, inc] = await Promise.all([this.all(network, "fromAddress", w, opts), this.all(network, "toAddress", w, opts)]);
    const seen = new Set<string>();
    const txs: HistTx[] = [];
    const tts: HistTokenTransfer[] = [];
    const internal: HistInternal[] = [];
    for (const t of [...out.items, ...inc.items]) {
      const key = t.uniqueId ?? `${t.hash}:${t.category}:${t.from}:${t.to}:${t.rawContract.value}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const ts = t.metadata?.blockTimestamp ? Math.floor(Date.parse(t.metadata.blockTimestamp) / 1000) : 0;
      const block = Number(BigInt(t.blockNum));
      if (t.category === "external") txs.push({ hash: lc(t.hash), blockNumber: block, timestamp: ts, from: lc(t.from), to: t.to ? lc(t.to) : null, value: hexToDec(t.rawContract.value), status: "success" });
      else if (t.category === "internal" && t.to) internal.push({ hash: lc(t.hash), blockNumber: block, timestamp: ts, from: lc(t.from), to: lc(t.to), value: hexToDec(t.rawContract.value) });
      else if (t.category === "erc20" && t.rawContract.address && t.to)
        tts.push({ hash: lc(t.hash), blockNumber: block, timestamp: ts, token: lc(t.rawContract.address), symbol: t.asset ?? undefined, decimals: t.rawContract.decimal ? Number(BigInt(t.rawContract.decimal)) : undefined, from: lc(t.from), to: lc(t.to), value: hexToDec(t.rawContract.value) });
    }
    const truncated = out.truncated || inc.truncated;
    let windowStart = 0;
    for (const s of [out, inc]) if (s.truncated && s.items.length) windowStart = Math.max(windowStart, Math.min(...s.items.map((t) => (t.metadata?.blockTimestamp ? Date.parse(t.metadata.blockTimestamp) / 1000 : 0))));
    const keep = <T extends { timestamp: number }>(xs: T[]) => (windowStart ? xs.filter((x) => x.timestamp >= windowStart) : xs);
    const all = [...txs, ...tts, ...internal].map((x) => x.timestamp);
    const coverage: Coverage = {
      complete: !truncated,
      providers: ["alchemy"],
      fetchedAt: Math.floor(Date.now() / 1000),
      oldestTimestamp: windowStart || (all.length ? Math.min(...all) : null),
      newestTimestamp: all.length ? Math.max(...all) : null,
      truncated: { txs: truncated, tokenTransfers: truncated, internal: truncated },
      counts: { txs: txs.length, tokenTransfers: tts.length, internal: internal.length },
      notes: ["Alchemy asset transfers exclude failed transactions and zero-value contract calls; transaction fees are not included.", ...(truncated ? ["History truncated by page limit."] : [])],
    };
    return { wallet: w, network, txs: keep(txs), tokenTransfers: keep(tts), internalTransfers: keep(internal), coverage };
  }

  async neighbor(address: string, network: NetworkContext): Promise<NeighborSnapshot> {
    const a = lc(address);
    try {
      const [inc, out] = await Promise.all([
        this.page(network, { toAddress: a, category: ["external", "internal", "erc20"], withMetadata: true, order: "asc", maxCount: "0x64" }),
        this.page(network, { fromAddress: a, category: ["external", "erc20"], withMetadata: true, order: "desc", maxCount: "0x64" }),
      ]);
      const ts = (t: AlchemyTransfer) => (t.metadata?.blockTimestamp ? Math.floor(Date.parse(t.metadata.blockTimestamp) / 1000) : 0);
      const firstNative = inc.transfers.find((t) => (t.category === "external" || t.category === "internal") && hexToDec(t.rawContract.value) !== "0");
      return {
        address: a,
        funder: firstNative ? { address: lc(firstNative.from), hash: lc(firstNative.hash), timestamp: ts(firstNative) } : null,
        tokenReceipts: inc.transfers.filter((t) => t.category === "erc20" && t.rawContract.address).map((t) => ({ token: lc(t.rawContract.address!), symbol: t.asset ?? undefined, timestamp: ts(t), hash: lc(t.hash) })),
        counterparties: [...new Set([...inc.transfers.map((t) => lc(t.from)), ...out.transfers.filter((t) => t.to).map((t) => lc(t.to!))])],
        isContract: null,
      };
    } catch (e) {
      return { address: a, funder: null, tokenReceipts: [], counterparties: [], isContract: null, error: (e as Error).message };
    }
  }
}

