import { ZERO } from "./classify";
import type { ClassifiedTx, EvidenceRef, GraphEdge, GraphNode, NeighborSnapshot, PricePoint, RelationSignal, RelationshipGraph, Trade, WalletHistory } from "./types";
import { HOUR, lc, toUnits } from "./util";

interface CpStat {
  address: string;
  inCount: number;
  outCount: number;
  inUsd: number;
  outUsd: number;
  priced: boolean;
  first: number;
  last: number;
  nativeTransfers: number;
  initiatedInbound: number;
  evidence: EvidenceRef[];
}

export const GRAPH_LIMITS = { maxCounterparties: 30, expandTop: 8 } as const;

/**
 * Direct (observed) transfer relationships, excluding swap and wrap legs:
 * routers and pools are not "relationships". Native transfers and token
 * transfers counted in both directions.
 */
export function directCounterparties(h: WalletHistory, txs: ClassifiedTx[], price: (asset: string, ts: number) => PricePoint | undefined): CpStat[] {
  const w = lc(h.wallet);
  const cat = new Map(txs.map((t) => [t.hash, t.category]));
  const stables = new Set(h.network.stablecoins.map((s) => lc(s.address)));
  const wrapped = h.network.wrappedNative ? lc(h.network.wrappedNative) : "";
  const stats = new Map<string, CpStat>();
  const add = (cp: string, dir: "in" | "out", ts: number, hash: string, usd: number | null, label: string, native: boolean, initiatedByCp: boolean) => {
    if (!cp || cp === w || cp === ZERO) return;
    const s = stats.get(cp) ?? { address: cp, inCount: 0, outCount: 0, inUsd: 0, outUsd: 0, priced: false, first: ts, last: ts, nativeTransfers: 0, initiatedInbound: 0, evidence: [] };
    if (dir === "in") s.inCount++;
    else s.outCount++;
    if (usd !== null) {
      s.priced = true;
      if (dir === "in") s.inUsd += usd;
      else s.outUsd += usd;
    }
    if (native) s.nativeTransfers++;
    if (initiatedByCp) s.initiatedInbound++;
    s.first = Math.min(s.first, ts);
    s.last = Math.max(s.last, ts);
    if (s.evidence.length < 6) s.evidence.push({ hash, timestamp: ts, label });
    stats.set(cp, s);
  };
  const isTransfer = (hash: string) => {
    const c = cat.get(lc(hash));
    return c === "transfer_in" || c === "transfer_out";
  };
  for (const t of h.txs) {
    if (t.status === "failed" || !isTransfer(t.hash)) continue;
    const v = toUnits(t.value, 18);
    if (!v) continue;
    const p = price("native", t.timestamp);
    const usd = p ? v * p.usd : null;
    const from = lc(t.from);
    const to = t.to ? lc(t.to) : "";
    if (from === w) add(to, "out", t.timestamp, lc(t.hash), usd, `Sent ${v.toPrecision(4)} ${h.network.nativeSymbol}`, true, false);
    else if (to === w) add(from, "in", t.timestamp, lc(t.hash), usd, `Received ${v.toPrecision(4)} ${h.network.nativeSymbol}`, true, true);
  }
  for (const t of h.internalTransfers) {
    if (!isTransfer(t.hash)) continue;
    const v = toUnits(t.value, 18);
    const p = price("native", t.timestamp);
    if (lc(t.to) === w) add(lc(t.from), "in", t.timestamp, lc(t.hash), p ? v * p.usd : null, `Received ${v.toPrecision(4)} ${h.network.nativeSymbol} (internal)`, true, false);
  }
  for (const t of h.tokenTransfers) {
    if (!isTransfer(t.hash) || t.decimals === undefined) continue;
    const v = toUnits(t.value, t.decimals);
    const token = lc(t.token);
    let usd: number | null = null;
    if (stables.has(token)) usd = v;
    else if (token === wrapped) {
      const p = price("native", t.timestamp);
      usd = p ? v * p.usd : null;
    }
    const sym = t.symbol ?? "tokens";
    if (lc(t.from) === w) add(lc(t.to), "out", t.timestamp, lc(t.hash), usd, `Sent ${v.toPrecision(4)} ${sym}`, false, false);
    else if (lc(t.to) === w) add(lc(t.from), "in", t.timestamp, lc(t.hash), usd, `Received ${v.toPrecision(4)} ${sym}`, false, false);
  }
  return [...stats.values()];
}

/** Earliest inbound native transfer: the observed funding source (only certain when history is complete). */
export function findFunder(h: WalletHistory): RelationshipGraph["funder"] {
  const w = lc(h.wallet);
  const candidates = [
    ...h.txs.filter((t) => t.status !== "failed" && t.to && lc(t.to) === w && lc(t.from) !== w && t.value !== "0").map((t) => ({ address: lc(t.from), hash: lc(t.hash), timestamp: t.timestamp })),
    ...h.internalTransfers.filter((t) => lc(t.to) === w && t.value !== "0").map((t) => ({ address: lc(t.from), hash: lc(t.hash), timestamp: t.timestamp })),
  ].sort((a, b) => a.timestamp - b.timestamp);
  return candidates[0] ?? null;
}

/** Relevance score used to pick counterparties for the graph and for second-degree expansion. */
export function cpRank(s: CpStat): number {
  const count = s.inCount + s.outCount;
  return count + s.nativeTransfers * 2 + s.outCount * 1.5 + (s.priced ? Math.log10(1 + s.inUsd + s.outUsd) : 0);
}

export function buildGraph(h: WalletHistory, txs: ClassifiedTx[], trades: Trade[], price: (asset: string, ts: number) => PricePoint | undefined, neighbors: NeighborSnapshot[] = []): RelationshipGraph {
  const w = lc(h.wallet);
  const notes: string[] = [];
  const stats = directCounterparties(h, txs, price)
    // single unsolicited inbound token transfers are usually airdrop spam
    .filter((s) => s.nativeTransfers > 0 || s.outCount > 0 || s.inCount >= 2 || s.priced)
    .sort((a, b) => cpRank(b) - cpRank(a))
    .slice(0, GRAPH_LIMITS.maxCounterparties);
  const funder = findFunder(h);
  if (funder && !h.coverage.complete) notes.push("History was truncated, so the earliest retrieved inbound transfer may not be the original funding source.");

  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  nodes.set(w, { id: w, kind: "subject", txCount: txs.length, volumeUsd: null, firstSeen: null, lastSeen: null, expanded: true });

  const edgeFor = (cp: string): GraphEdge => {
    let e = edges.get(cp);
    if (!e) {
      e = { source: w, target: cp, basis: "inferred", strength: 0, signals: [], inCount: 0, outCount: 0, inUsd: null, outUsd: null };
      edges.set(cp, e);
    }
    return e;
  };
  const push = (cp: string, sig: RelationSignal) => {
    const e = edgeFor(cp);
    e.signals.push(sig);
    if (sig.basis === "observed") e.basis = "observed";
    e.strength = Math.min(1, 1 - e.signals.reduce((a, s) => a * (1 - s.strength), 1));
  };

  for (const s of stats) {
    const count = s.inCount + s.outCount;
    nodes.set(s.address, { id: s.address, kind: "counterparty", txCount: count, volumeUsd: s.priced ? s.inUsd + s.outUsd : null, firstSeen: s.first, lastSeen: s.last, expanded: false });
    const e = edgeFor(s.address);
    e.inCount = s.inCount;
    e.outCount = s.outCount;
    e.inUsd = s.priced ? s.inUsd : null;
    e.outUsd = s.priced ? s.outUsd : null;
    push(s.address, {
      type: "direct-transfer",
      basis: "observed",
      strength: Math.min(0.9, 0.2 + 0.1 * count + (s.nativeTransfers ? 0.1 : 0)),
      description: `${count} direct transfer${count === 1 ? "" : "s"} (${s.outCount} sent, ${s.inCount} received)`,
      evidence: s.evidence,
    });
  }

  if (funder) {
    const n = nodes.get(funder.address);
    if (n) n.kind = "funder";
    else nodes.set(funder.address, { id: funder.address, kind: "funder", txCount: 1, volumeUsd: null, firstSeen: funder.timestamp, lastSeen: funder.timestamp, expanded: false });
    push(funder.address, { type: "funding-source", basis: "observed", strength: 0.7, description: "Earliest retrieved inbound native transfer (funding source)", evidence: [{ hash: funder.hash, timestamp: funder.timestamp, label: "First funding transfer" }] });
  }

  // Sells whose proceeds a router paid straight to another address (see routed.ts).
  const proceeds = new Map<string, Trade[]>();
  for (const t of trades) if (t.side === "sell" && t.proceedsTo && t.proceedsTo !== w) proceeds.set(t.proceedsTo, [...(proceeds.get(t.proceedsTo) ?? []), t]);
  for (const [to, ts] of proceeds) {
    if (!nodes.has(to)) nodes.set(to, { id: to, kind: "counterparty", txCount: ts.length, volumeUsd: null, firstSeen: ts[0]!.timestamp, lastSeen: ts[ts.length - 1]!.timestamp, expanded: false });
    push(to, {
      type: "sale-proceeds-recipient",
      basis: "observed",
      strength: Math.min(0.9, 0.5 + 0.05 * ts.length),
      description: `Received the proceeds of ${ts.length} of this wallet's sell${ts.length === 1 ? "" : "s"}, paid out by the router rather than sent by the wallet`,
      evidence: ts.slice(-5).map((t) => ({ hash: t.hash, timestamp: t.timestamp, label: `Sell of ${t.token.symbol}` })),
    });
  }

  // Second-degree, inferred signals
  const myCps = new Set(stats.map((s) => s.address));
  const myBuys = trades.filter((t) => t.side === "buy");
  const myTokens = new Set(trades.map((t) => t.token.address));
  for (const nb of neighbors) {
    const a = lc(nb.address);
    if (a === w) continue;
    const node = nodes.get(a);
    if (node) node.expanded = !nb.error;
    if (nb.error) continue;
    if (nb.funder && lc(nb.funder.address) === w) {
      push(a, { type: "funded-by-wallet", basis: "observed", strength: 0.8, description: "This wallet sent the counterparty its first retrieved funding", evidence: [{ hash: nb.funder.hash, timestamp: nb.funder.timestamp, label: "Funding transfer" }] });
    }
    if (funder && nb.funder && lc(nb.funder.address) === funder.address) {
      push(a, { type: "shared-funder", basis: "inferred", strength: 0.55, description: `Both wallets were first funded by ${funder.address.slice(0, 10)}…. Exchanges and bridges fund many unrelated wallets.`, evidence: [{ hash: funder.hash, timestamp: funder.timestamp, label: "Subject funding" }, { hash: nb.funder.hash, timestamp: nb.funder.timestamp, label: "Counterparty funding" }] });
    }
    const theirCps = new Set(nb.counterparties.map(lc).filter((x) => x !== w && x !== a));
    const shared = [...theirCps].filter((x) => myCps.has(x));
    const union = new Set([...theirCps, ...myCps]).size;
    if (shared.length >= 3 && union) {
      const j = shared.length / union;
      push(a, { type: "common-counterparties", basis: "inferred", strength: Math.min(0.6, j * 3), description: `${shared.length} counterparties in common (Jaccard ${j.toFixed(2)})`, evidence: [] });
    }
    const matches: EvidenceRef[] = [];
    for (const b of myBuys) {
      const r = nb.tokenReceipts.find((x) => lc(x.token) === b.token.address && Math.abs(x.timestamp - b.timestamp) <= HOUR);
      if (r) matches.push({ hash: b.hash, timestamp: b.timestamp, label: `Both acquired ${b.token.symbol} within 1h (theirs: ${r.hash.slice(0, 10)}…)`, token: b.token.address });
    }
    if (matches.length >= 2) push(a, { type: "timing-similarity", basis: "inferred", strength: Math.min(0.7, matches.length / 6), description: `${matches.length} tokens acquired by both wallets within one hour of each other`, evidence: matches.slice(0, 6) });
    const sharedTokens = [...new Set(nb.tokenReceipts.map((r) => lc(r.token)))].filter((t) => myTokens.has(t));
    if (sharedTokens.length >= 3) push(a, { type: "shared-tokens", basis: "inferred", strength: Math.min(0.4, sharedTokens.length / 15), description: `${sharedTokens.length} traded tokens in common`, evidence: [] });
  }

  if (neighbors.length) notes.push(`Second-degree data (funding source, recent token receipts, counterparties) was retrieved for ${neighbors.filter((n) => !n.error).length} of the top counterparties only.`);
  notes.push("Observed links are transfers seen on-chain. Inferred links are statistical patterns; neither establishes common ownership.");

  return { nodes: [...nodes.values()], edges: [...edges.values()].filter((e) => e.signals.length), funder, notes };
}
