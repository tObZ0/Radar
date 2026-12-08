import type { DnaProfile, ScoreKey } from "./types";
import { fmtUsd } from "./util";

export interface ProfileSnapshot {
  generatedAt: number;
  tradeIds: string[];
  tokens: string[];
  counterparties: string[];
  scores: Partial<Record<ScoreKey, number | null>>;
  labels: string[];
}

export interface AlertThresholds {
  newToken: boolean;
  largeTxUsd: number;
  disposalUsd: number;
  /** Share of a position's bought quantity sold in one trade. */
  disposalShare: number;
  newCounterparty: boolean;
  behaviorChange: boolean;
  scoreDelta: number;
  accumulationBuys: number;
}

export const DEFAULT_THRESHOLDS: AlertThresholds = {
  newToken: true,
  largeTxUsd: 25_000,
  disposalUsd: 10_000,
  disposalShare: 0.5,
  newCounterparty: true,
  behaviorChange: true,
  scoreDelta: 15,
  accumulationBuys: 3,
};

export type AlertKind = "NEW_TOKEN" | "LARGE_TX" | "DISPOSAL" | "NEW_COUNTERPARTY" | "BEHAVIOR_CHANGE" | "ACCUMULATION";

export interface DetectedAlert {
  kind: AlertKind;
  dedupeKey: string;
  title: string;
  body: string;
  severity: "info" | "notable" | "high";
  hash?: string;
  token?: string;
  timestamp: number;
}

export function snapshotOf(p: DnaProfile): ProfileSnapshot {
  return {
    generatedAt: p.generatedAt,
    tradeIds: p.trades.map((t) => t.id).slice(-2000),
    tokens: [...new Set(p.trades.map((t) => t.token.address))],
    counterparties: p.relationships.nodes.filter((n) => n.kind !== "subject").map((n) => n.id),
    scores: Object.fromEntries(Object.entries(p.scores).map(([k, s]) => [k, s.value])) as ProfileSnapshot["scores"],
    labels: p.classifications.map((c) => c.key),
  };
}

/**
 * Compare a fresh profile against the previous snapshot and emit alerts for
 * new activity only. Every alert references the transaction(s) behind it.
 */
export function diffProfiles(prev: ProfileSnapshot, next: DnaProfile, th: AlertThresholds = DEFAULT_THRESHOLDS): DetectedAlert[] {
  const out: DetectedAlert[] = [];
  const seen = new Set(prev.tradeIds);
  const oldest = prev.tradeIds.length ? 0 : prev.generatedAt; // with no prior trades, only alert on trades after the snapshot
  const fresh = next.trades.filter((t) => !seen.has(t.id) && t.timestamp >= oldest);
  const knownTokens = new Set(prev.tokens);

  for (const t of fresh) {
    if (th.newToken && t.side === "buy" && !knownTokens.has(t.token.address)) {
      knownTokens.add(t.token.address);
      out.push({ kind: "NEW_TOKEN", dedupeKey: `new-token:${t.token.address}`, title: `New token: ${t.token.symbol}`, body: `First purchase of ${t.token.symbol}${t.usdValue !== null ? ` (${fmtUsd(t.usdValue)})` : ""}.`, severity: "notable", hash: t.hash, token: t.token.address, timestamp: t.timestamp });
    }
    if (t.usdValue !== null && t.usdValue >= th.largeTxUsd) {
      out.push({ kind: "LARGE_TX", dedupeKey: `large:${t.id}`, title: `Large ${t.side}: ${fmtUsd(t.usdValue)} ${t.token.symbol}`, body: `${t.side === "buy" ? "Bought" : "Sold"} ${t.amount.toPrecision(4)} ${t.token.symbol} for ${fmtUsd(t.usdValue)}.`, severity: "high", hash: t.hash, token: t.token.address, timestamp: t.timestamp });
    }
    if (t.side === "sell") {
      const pos = next.positions.find((p) => p.id === t.positionId);
      const share = pos && pos.boughtAmount + pos.transferredInAmount > 0 ? t.amount / (pos.boughtAmount + pos.transferredInAmount) : null;
      if ((t.usdValue !== null && t.usdValue >= th.disposalUsd) || (share !== null && share >= th.disposalShare)) {
        out.push({ kind: "DISPOSAL", dedupeKey: `disposal:${t.id}`, title: `Significant disposal: ${t.token.symbol}`, body: `Sold ${share !== null ? `${Math.round(share * 100)}% of the position` : t.token.symbol}${t.usdValue !== null ? ` for ${fmtUsd(t.usdValue)}` : ""}.`, severity: "high", hash: t.hash, token: t.token.address, timestamp: t.timestamp });
      }
    }
  }

  if (th.accumulationBuys > 0) {
    const byPos = new Map<string, typeof fresh>();
    for (const t of fresh) byPos.set(t.positionId, [...(byPos.get(t.positionId) ?? []), t]);
    for (const [pid, ts] of byPos) {
      const buys = ts.filter((t) => t.side === "buy");
      if (buys.length >= th.accumulationBuys && !ts.some((t) => t.side === "sell")) {
        const last = buys[buys.length - 1]!;
        out.push({ kind: "ACCUMULATION", dedupeKey: `acc:${pid}:${last.id}`, title: `Accumulating ${last.token.symbol}`, body: `${buys.length} buys of ${last.token.symbol} since the last check with no sells.`, severity: "notable", hash: last.hash, token: last.token.address, timestamp: last.timestamp });
      }
    }
  }

  if (th.newCounterparty) {
    const known = new Set(prev.counterparties);
    for (const n of next.relationships.nodes) {
      if (n.kind === "subject" || known.has(n.id) || (n.lastSeen ?? 0) < prev.generatedAt) continue;
      const e = next.relationships.edges.find((x) => x.target === n.id);
      const evd = e?.signals.flatMap((s) => s.evidence)[0];
      out.push({ kind: "NEW_COUNTERPARTY", dedupeKey: `cp:${n.id}`, title: `New wallet interaction`, body: `Transferred with ${n.id.slice(0, 10)}…${n.id.slice(-4)} for the first time.`, severity: "info", hash: evd?.hash, timestamp: n.lastSeen ?? next.generatedAt });
    }
  }

  if (th.behaviorChange) {
    const before = new Set(prev.labels);
    const after = new Set(next.classifications.map((c) => c.key));
    const added = next.classifications.filter((c) => !before.has(c.key));
    const removed = prev.labels.filter((l) => !after.has(l as never));
    if (added.length || removed.length) {
      out.push({ kind: "BEHAVIOR_CHANGE", dedupeKey: `labels:${[...after].sort().join(",")}`, title: "Behavioral classification changed", body: [added.length ? `Now: ${added.map((c) => c.label).join(", ")}` : "", removed.length ? `No longer: ${removed.join(", ")}` : ""].filter(Boolean).join(". "), severity: "notable", timestamp: next.generatedAt });
    }
    for (const [k, s] of Object.entries(next.scores)) {
      const was = prev.scores[k as ScoreKey];
      if (was === null || was === undefined || s.value === null) continue;
      if (Math.abs(s.value - was) >= th.scoreDelta) {
        out.push({ kind: "BEHAVIOR_CHANGE", dedupeKey: `score:${k}:${s.value}`, title: `${s.label} score ${s.value > was ? "rose" : "fell"} ${was} → ${s.value}`, body: s.explanation, severity: "info", timestamp: next.generatedAt });
      }
    }
  }
  return out;
}
