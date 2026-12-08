import type { Classification, Confidence, EarlyEntryReport, EvidenceRef, LabelCriterion, LabelKey, Position, Score, ScoreKey, Trade, WalletMetrics } from "./types";
import { DAY, fmtDuration, median, pct } from "./util";

const ge = (metric: string, value: number | null, threshold: number, display: (v: number | null) => string): LabelCriterion => ({ metric, value, op: ">=", threshold, passed: value !== null && value >= threshold, display: display(value), thresholdDisplay: `≥ ${display(threshold)}` });
const le = (metric: string, value: number | null, threshold: number, display: (v: number | null) => string): LabelCriterion => ({ metric, value, op: "<=", threshold, passed: value !== null && value <= threshold, display: display(value), thresholdDisplay: `≤ ${display(threshold)}` });
const between = (metric: string, value: number | null, lo: number, hi: number, display: (v: number | null) => string): LabelCriterion => ({ metric, value, op: "between", threshold: [lo, hi], passed: value !== null && value >= lo && value <= hi, display: display(value), thresholdDisplay: `${display(lo)} – ${display(hi)}` });
const n = (v: number | null) => (v === null ? "n/a" : v.toFixed(v % 1 ? 1 : 0));
const days = (v: number | null) => (v === null ? "n/a" : fmtDuration(v * DAY));

export const LABEL_TEXT: Record<LabelKey, string> = {
  "early-accumulator": "Early Accumulator",
  "momentum-trader": "Momentum Trader",
  "swing-trader": "Swing Trader",
  "long-term-holder": "Long-Term Holder",
  "high-frequency-trader": "High-Frequency Trader",
  "smart-money-candidate": "Smart Money Candidate",
  "opportunistic-trader": "Opportunistic Trader",
  "consistent-seller": "Consistent Seller",
  "low-activity": "Low-Activity Wallet",
};

/**
 * Rule definitions. A label applies only when every criterion passes. These
 * thresholds are documented in the methodology page and are the single source
 * for both the label and its explanation.
 */
export function classify(i: { metrics: WalletMetrics; scores: Record<ScoreKey, Score>; early: EarlyEntryReport; positions: Position[]; trades: Trade[]; now: number }): Classification[] {
  const { metrics: m, scores: s, early, positions, trades, now } = i;
  const closed = positions.filter((p) => p.status === "closed");
  const holdDays = m.medianHoldingSeconds.value === null ? null : m.medianHoldingSeconds.value / DAY;
  const tradesPerActiveDay = m.activeDays ? trades.length / m.activeDays : null;
  const recentTrades = trades.filter((t) => t.timestamp >= now - 90 * DAY);
  const recentSellShare = recentTrades.length ? recentTrades.filter((t) => t.side === "sell").length / recentTrades.length : null;
  const tradesPerToken = m.tokensTraded ? trades.length / m.tokensTraded : null;
  const chaseEntries = early.entries.filter((e) => e.preEntryChange7d !== null);
  const chaseRate = chaseEntries.length >= 5 ? chaseEntries.filter((e) => e.preEntryChange7d! >= 0.2).length / chaseEntries.length : null;
  const heldOpenDays = median(positions.filter((p) => p.status === "open").map((p) => (now - p.openedAt) / DAY));
  const recent180 = trades.filter((t) => t.timestamp >= now - 180 * DAY).length;
  // Wallet activity of any kind (not only trades): a payment or exchange wallet with
  // thousands of transfers and no swaps is not "low activity".
  const lastActiveDaysAgo = m.lastActive === null ? null : (now - m.lastActive) / DAY;
  const txsPerActiveDay = m.activeDays ? m.totalTxs / m.activeDays : null;
  const earlyHits = early.entries.filter((e) => e.early && e.hit).length;

  const rules: { key: LabelKey; criteria: LabelCriterion[]; rationale: string; evidence: EvidenceRef[]; sample: number }[] = [
    {
      key: "smart-money-candidate",
      criteria: [
        ge("Closed positions with known PnL", closed.filter((p) => p.realizedPnlUsd !== null).length, 10, n),
        ge("Win rate", m.winRate.value, 0.55, pct),
        ge("Profitability score", s.profitability.value, 65, n),
        ge("Early entries that were hits", earlyHits, 5, n),
      ],
      rationale: "Repeated profitable trading across at least 10 closed positions together with at least 5 early entries followed by large price rises. A candidate label: it reflects past results only.",
      evidence: [...s.earlyEntry.evidence.slice(0, 3), ...s.profitability.evidence.slice(0, 2)],
      sample: closed.length,
    },
    {
      key: "early-accumulator",
      criteria: [ge("Early Entry score", s.earlyEntry.value, 60, n), ge("Accumulation score", s.accumulation.value, 60, n), ge("Evaluated entries", early.evaluated, 5, n)],
      rationale: "Enters tokens early in their market history and builds positions over several buys.",
      evidence: [...s.earlyEntry.evidence.slice(0, 3), ...s.accumulation.evidence.slice(0, 2)],
      sample: early.evaluated,
    },
    {
      key: "momentum-trader",
      criteria: [ge("Entries after a ≥20% 7-day rise", chaseRate, 0.5, pct), le("Median holding (days)", holdDays, 7, days)],
      rationale: "Most entries follow a recent price run-up and positions are held for under a week.",
      evidence: early.entries.filter((e) => (e.preEntryChange7d ?? 0) >= 0.2).slice(0, 4).map((e) => ({ hash: e.hash, timestamp: e.timestamp, label: `Bought ${e.token.symbol} after ${pct(e.preEntryChange7d)} 7d rise`, token: e.token.address })),
      sample: chaseEntries.length,
    },
    {
      key: "swing-trader",
      criteria: [between("Median holding (days)", holdDays, 1, 30, days), ge("Closed positions", closed.length, 8, n)],
      rationale: "Positions are typically held between one day and one month.",
      evidence: s.discipline.evidence.slice(0, 2),
      sample: closed.length,
    },
    {
      key: "long-term-holder",
      criteria: [
        ge("Median holding of closed or open positions (days)", Math.max(holdDays ?? 0, heldOpenDays ?? 0) || null, 90, days),
        ge("Positions", positions.length, 3, n),
      ],
      rationale: "Holds positions for three months or longer.",
      evidence: positions.filter((p) => (p.avgHoldingSeconds ?? (now - p.openedAt)) >= 90 * DAY).slice(0, 4).map((p) => ({ hash: p.entryTxs[0] ?? "", timestamp: p.openedAt, label: `${p.token.symbol} held ${fmtDuration(p.avgHoldingSeconds ?? now - p.openedAt)}`, token: p.token.address })).filter((e) => e.hash),
      sample: positions.length,
    },
    {
      key: "high-frequency-trader",
      criteria: [ge("Trades per active day", tradesPerActiveDay, 5, n), ge("Active days", m.activeDays, 20, n), le("Median holding (days)", holdDays, 1, days)],
      rationale: "Trades many times per active day with sub-day holding periods.",
      evidence: s.activity.evidence,
      sample: m.activeDays,
    },
    {
      key: "opportunistic-trader",
      criteria: [ge("Tokens traded", m.tokensTraded, 15, n), le("Trades per token", tradesPerToken, 3, n), le("Consistency score", s.consistency.value ?? null, 45, n)],
      rationale: "Trades many different tokens briefly without a stable, repeated pattern.",
      evidence: s.activity.evidence,
      sample: m.tokensTraded,
    },
    {
      key: "consistent-seller",
      criteria: [ge("Sell share of trades, last 90d", recentSellShare, 0.65, pct), ge("Trades, last 90d", recentTrades.length, 8, n)],
      rationale: "Most recent trading activity is selling: the wallet has been distributing holdings.",
      evidence: recentTrades.filter((t) => t.side === "sell").slice(-4).map((t) => ({ hash: t.hash, timestamp: t.timestamp, label: `Sold ${t.token.symbol}`, token: t.token.address })),
      sample: recentTrades.length,
    },
    {
      key: "low-activity",
      criteria: [le("Trades, last 180 days", recent180, 5, n), le("Transactions per active day", txsPerActiveDay, 10, (v) => (v === null ? "n/a" : v.toFixed(1)))],
      rationale: lastActiveDaysAgo !== null && lastActiveDaysAgo > 180 ? "Five or fewer trades in the last 180 days of retrieved history, and no recent activity." : "Five or fewer trades in the last 180 days of retrieved history, with light overall transaction activity.",
      evidence: [],
      sample: trades.length,
    },
  ];

  const level = (sample: number): Confidence => (sample >= 30 ? "high" : sample >= 10 ? "medium" : "low");
  return rules
    .filter((r) => r.criteria.every((c) => c.passed))
    .map((r) => ({ key: r.key, label: LABEL_TEXT[r.key], confidence: r.key === "low-activity" ? "high" : level(r.sample), rationale: r.rationale, criteria: r.criteria, evidence: r.evidence }));
}

/** All rules evaluated, including failing ones (for the methodology view). */
export function labelCatalog() {
  return Object.entries(LABEL_TEXT).map(([key, label]) => ({ key: key as LabelKey, label }));
}
