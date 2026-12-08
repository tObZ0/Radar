import type { ClassifiedTx, HistPayout, HistTx, NetworkContext, WalletHistory } from "./types";

/**
 * Routed sells: the wallet sends a token into a router or pool and the quote
 * proceeds (ETH, wrapped native, stablecoins) are paid to a different address,
 * typically a trading bot paying a collector wallet. The wallet's own
 * history shows only a token leaving, so without the payout legs these sells
 * look like plain transfers out and no profit or loss can be computed.
 *
 * Detection needs no router list. A candidate is a transaction the wallet
 * sent in which it only lost exactly one token, through a call to some
 * contract other than that token (a direct ERC-20 transfer is excluded). It
 * becomes a sell only if the transaction's own transfers show quote assets
 * paid to a final recipient: an address that receives in the transaction but
 * never sends anything in it (pools and routers in multi-hop swaps send
 * onwards, so they are excluded).
 */

const lc = (s: string) => s.toLowerCase();

export interface TxTransfers {
  internal: { from: string; to: string; value: string }[];
  tokens: { token: string; symbol?: string; decimals?: number; from: string; to: string; value: string }[];
}

/** Hashes of routed-sell candidates, newest first. */
export function routedSellCandidates(h: WalletHistory, txs: ClassifiedTx[]): string[] {
  const sent = new Map<string, HistTx>();
  for (const t of h.txs) sent.set(lc(t.hash), t);
  return txs
    .filter((t) => {
      if (!t.initiatedByWallet || t.category !== "transfer_out") return false;
      if (t.deltas.length !== 1) return false;
      const d = t.deltas[0]!;
      if (d.asset.kind !== "token" || d.amount >= 0) return false;
      const to = sent.get(lc(t.hash))?.to;
      return Boolean(to && lc(to) !== d.asset.address);
    })
    .sort((a, b) => b.timestamp - a.timestamp)
    .map((t) => lc(t.hash));
}

/** Quote-asset payouts to final recipients other than the wallet, from one transaction's transfers. */
export function payoutsFromTransfers(hash: string, wallet: string, txTo: string | null, legs: TxTransfers, n: NetworkContext): HistPayout[] {
  const w = lc(wallet);
  const router = txTo ? lc(txTo) : "";
  const zero = "0x0000000000000000000000000000000000000000";
  const senders = new Set<string>([...legs.internal.map((l) => lc(l.from)), ...legs.tokens.map((l) => lc(l.from))]);
  const stables = new Map(n.stablecoins.map((s) => [lc(s.address), s]));
  const wrapped = n.wrappedNative ? lc(n.wrappedNative) : undefined;
  const final = (to: string) => {
    const a = lc(to);
    return a !== w && a !== router && a !== zero && !senders.has(a);
  };
  const out: HistPayout[] = [];
  for (const l of legs.internal) {
    if (final(l.to) && l.value !== "0") out.push({ hash: lc(hash), to: lc(l.to), asset: "native", symbol: n.nativeSymbol, decimals: 18, value: l.value });
  }
  for (const l of legs.tokens) {
    const token = lc(l.token);
    const stable = stables.get(token);
    if (!stable && token !== wrapped) continue;
    if (!final(l.to) || l.value === "0") continue;
    out.push({ hash: lc(hash), to: lc(l.to), asset: token, symbol: stable?.symbol ?? l.symbol, decimals: stable?.decimals ?? l.decimals ?? 18, value: l.value });
  }
  return out;
}

export interface PayoutLookupResult {
  payouts: HistPayout[];
  looked: number;
  candidates: number;
  failed: number;
}

/**
 * Look up the payouts of up to `limit` routed-sell candidates (newest first),
 * `concurrency` at a time. Lookup failures are counted, never fatal.
 */
export async function lookupPayouts(
  h: WalletHistory,
  candidates: string[],
  fetchTransfers: (hash: string) => Promise<TxTransfers>,
  opts: { limit: number; concurrency?: number },
): Promise<PayoutLookupResult> {
  const sentTo = new Map(h.txs.map((t) => [lc(t.hash), t.to]));
  const todo = candidates.slice(0, Math.max(0, opts.limit));
  const payouts: HistPayout[] = [];
  let failed = 0;
  let i = 0;
  const worker = async () => {
    while (i < todo.length) {
      const hash = todo[i++]!;
      try {
        const legs = await fetchTransfers(hash);
        payouts.push(...payoutsFromTransfers(hash, h.wallet, sentTo.get(hash) ?? null, legs, h.network));
      } catch {
        failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(opts.concurrency ?? 3, todo.length) }, worker));
  return { payouts, looked: todo.length, candidates: candidates.length, failed };
}
