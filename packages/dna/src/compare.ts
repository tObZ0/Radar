import type { DnaProfile, ScoreKey } from "./types";

export interface ComparisonRow {
  key: string;
  label: string;
  unit: "usd" | "pct" | "seconds" | "count" | "score" | "per-week" | "days";
  values: (number | null)[];
  /** Index of the best value when "higher is better" or "lower is better" applies. */
  best: number | null;
  better: "higher" | "lower" | null;
}

const SCORE_KEYS: ScoreKey[] = ["profitability", "earlyEntry", "discipline", "consistency", "accumulation", "activity"];

/** Side-by-side comparison of computed metrics. Unavailable values stay null and never win. */
export function compareProfiles(profiles: DnaProfile[]) {
  const row = (key: string, label: string, unit: ComparisonRow["unit"], better: ComparisonRow["better"], get: (p: DnaProfile) => number | null): ComparisonRow => {
    const values = profiles.map(get).map((v) => (v === null || !Number.isFinite(v) ? null : v));
    let best: number | null = null;
    if (better) {
      values.forEach((v, i) => {
        if (v === null) return;
        if (best === null || (better === "higher" ? v > values[best]! : v < values[best]!)) best = i;
      });
      if (values.filter((v) => v !== null).length < 2) best = null;
    }
    return { key, label, unit, values, best, better };
  };
  const rows: ComparisonRow[] = [
    row("realized", "Realized PnL", "usd", "higher", (p) => p.metrics.realizedPnlUsd.value),
    row("unrealized", "Unrealized PnL (est.)", "usd", "higher", (p) => p.metrics.unrealizedPnlUsd.value),
    row("winRate", "Win rate", "pct", "higher", (p) => p.metrics.winRate.value),
    row("medianHold", "Median holding", "seconds", null, (p) => p.metrics.medianHoldingSeconds.value),
    row("medianBuy", "Median position size", "usd", null, (p) => p.metrics.medianBuyUsd.value),
    row("tradesPerWeek", "Trades per week", "per-week", null, (p) => p.metrics.tradesPerWeek.value),
    row("tokens", "Tokens traded", "count", null, (p) => p.metrics.tokensTraded),
    row("closed", "Closed positions", "count", null, (p) => p.metrics.closedPositions),
    row("earlyHitRate", "Early entry hit rate", "pct", "higher", (p) => p.early.hitRate),
    row("tokenAge", "Median token age at entry", "days", "lower", (p) => p.early.medianTokenAgeDays),
    row("activeDays", "Active days", "count", null, (p) => p.metrics.activeDays),
    ...SCORE_KEYS.map((k) => row(`score:${k}`, `${profiles[0]?.scores[k].label ?? k} score`, "score", "higher", (p) => p.scores[k].value)),
  ];
  const labels = profiles.map((p) => p.classifications.map((c) => c.label));
  const allLabels = [...new Set(labels.flat())];
  const tokenSets = profiles.map((p) => new Set(p.trades.map((t) => t.token.address)));
  const sharedTokens = [...tokenSets[0] ?? []].filter((t) => tokenSets.every((s) => s.has(t)));
  return {
    wallets: profiles.map((p) => ({ wallet: p.wallet, network: p.network.slug, dataMode: p.dataMode, generatedAt: p.generatedAt })),
    rows,
    labels: allLabels.map((l) => ({ label: l, has: labels.map((ls) => ls.includes(l)) })),
    sharedTokens: sharedTokens.map((a) => profiles[0]!.trades.find((t) => t.token.address === a)!.token),
    monthly: profiles.map((p) => p.metrics.monthly),
    holding: profiles.map((p) => p.metrics.holdingBuckets),
  };
}
