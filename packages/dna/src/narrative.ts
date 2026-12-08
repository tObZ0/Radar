import type { DnaProfile } from "./types";
import { DAY, fmtDuration, fmtUsd, pct } from "./util";

/**
 * Deterministic, template-based summary. Every sentence is built from a
 * computed metric; nothing here is generated freely. The optional AI layer
 * rewrites this evidence into prose but this remains the fallback and the
 * reference.
 */
export function summarize(p: DnaProfile): string[] {
  const m = p.metrics;
  const out: string[] = [];
  if (m.totalTxs === 0) return ["No activity was found for this wallet on this network."];
  const span = m.firstSeen && m.lastActive ? (m.lastActive - m.firstSeen) / DAY : null;
  out.push(
    `Observed ${m.totalTxs.toLocaleString("en-US")} transactions over ${span === null ? "an unknown period" : fmtDuration(span * DAY)}${m.firstSeenIsLowerBound ? " (most recent history only)" : ""}, including ${m.swaps} swaps across ${m.tokensTraded} tokens.`,
  );
  if (m.closedPositions) {
    out.push(
      `${m.closedPositions} positions were opened and closed: win rate ${pct(m.winRate.value)}, realized PnL ${fmtUsd(m.realizedPnlUsd.value)}${m.realizedPnlUsd.reason && m.realizedPnlUsd.value !== null ? ` (${m.realizedPnlUsd.reason.toLowerCase()})` : ""}, median holding ${fmtDuration(m.medianHoldingSeconds.value)}.`,
    );
  }
  const labels = p.classifications.map((c) => c.label);
  if (labels.length) out.push(`Behavioral classification: ${labels.join(", ")}.`);
  const notable = p.behavior.filter((b) => b.confidence !== "insufficient" && !/insufficient|no timing edge|stable position|steady/i.test(b.verdict));
  for (const b of notable.slice(0, 3)) out.push(`${b.title}: ${b.verdict.toLowerCase()}. ${b.summary}`);
  if (p.early.evaluated >= 3) out.push(`Early entry: ${p.early.hits} of ${p.early.evaluated} measured entries preceded a ≥50% price rise within 30 days. This describes past entries only and does not predict future trades.`);
  return out;
}
