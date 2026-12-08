import type { BehaviorFinding, Confidence, EarlyEntryReport, EvidenceRef, MetricValue, Position, PricePoint, Score, ScoreKey, Trade, WalletMetrics } from "./types";
import { DAY, fmtDuration, fmtUsd, median, pct, slope } from "./util";

const conf = (n: number, lo = 3, mid = 10, hi = 30): Confidence => (n < lo ? "insufficient" : n < mid ? "low" : n < hi ? "medium" : "high");
const m = (key: string, label: string, value: number | null, unit: MetricValue["unit"], reason?: string): MetricValue => ({ key, label, value: value !== null && Number.isFinite(value) ? value : null, unit, ...(value === null ? { reason: reason ?? "Not enough data" } : {}) });
const ev = (t: { hash: string; timestamp: number }, label: string, token?: string): EvidenceRef => ({ hash: t.hash, timestamp: t.timestamp, label, token });

export interface BehaviorInputs {
  metrics: WalletMetrics;
  positions: Position[];
  trades: Trade[];
  early: EarlyEntryReport;
  scores: Record<ScoreKey, Score>;
  historical: (asset: string, ts: number) => PricePoint | undefined;
  now: number;
  /** Start of the observed history (first seen, or the oldest retrieved record when truncated). Absent = unknown, treated as long enough. */
  historyStart?: number | null;
}

/**
 * Eight behavioural dimensions. Each finding states what was measured, the
 * values, and the transactions that support it. Verdicts are descriptive of
 * past behaviour only.
 */
export function analyzeBehavior(i: BehaviorInputs): BehaviorFinding[] {
  const { metrics: mt, positions, trades, early, now } = i;
  const closed = positions.filter((p) => p.status === "closed");
  const buys = trades.filter((t) => t.side === "buy");
  const sells = trades.filter((t) => t.side === "sell");
  const out: BehaviorFinding[] = [];

  /* 1. Entry timing */
  {
    const momentum = early.entries.filter((e) => e.preEntryChange7d !== null);
    const chased = momentum.filter((e) => e.preEntryChange7d! >= 0.2);
    const verdict =
      early.evaluated < 3
        ? "Insufficient data"
        : early.hitRate !== null && early.hitRate >= 0.4
          ? "Enters ahead of large moves"
          : momentum.length >= 3 && chased.length / momentum.length >= 0.5
            ? "Buys into strength"
            : "No timing edge observed";
    out.push({
      key: "entryTiming",
      title: "Entry timing",
      verdict,
      summary:
        early.evaluated < 3
          ? `Only ${early.evaluated} entries have enough market price history to measure what happened after the buy.`
          : `${early.hits} of ${early.evaluated} entries (${pct(early.hitRate)}) were followed by a ≥50% price rise within 30 days. Median 30-day move after entry: ${pct(early.medianChange30d)}. ${momentum.length ? `${chased.length} of ${momentum.length} entries came after the price had already risen ≥20% in the prior 7 days.` : ""}`,
      metrics: [
        m("hitRate", "Entries followed by ≥ +50%", early.hitRate, "pct"),
        m("medianChange30d", "Median 30d change after entry", early.medianChange30d, "pct"),
        m("medianTokenAge", "Median token age at entry", early.medianTokenAgeDays, "days", "First recorded price unavailable"),
        m("chaseRate", "Entries after a ≥20% 7d run-up", momentum.length ? chased.length / momentum.length : null, "pct"),
        m("volumeChange", "Volume change after entry", null, "ratio", early.volumeDataAvailable ? undefined : "Historical DEX volume is not provided by the configured market data source"),
      ],
      evidence: early.entries
        .filter((e) => e.hit)
        .slice(0, 5)
        .map((e) => ev(e, `Bought ${e.token.symbol}; ${pct(e.change30d ?? e.change7d)} within ${e.change30d !== null ? "30d" : "7d"}`, e.token.address)),
      confidence: conf(early.evaluated),
    });
  }

  /* 2. Exit timing */
  {
    const exits = sells.filter((t) => t.timestamp + 7 * DAY <= now);
    const post = exits
      .map((t) => {
        const p0 = i.historical(t.token.address, t.timestamp)?.usd;
        const p7 = i.historical(t.token.address, t.timestamp + 7 * DAY)?.usd;
        return p0 && p7 ? { t, change: p7 / p0 - 1 } : null;
      })
      .filter((x): x is { t: Trade; change: number } => x !== null);
    const soldEarly = post.filter((x) => x.change >= 0.25);
    const wellTimed = post.filter((x) => x.change <= -0.15);
    const styles = { single: 0, gradual: 0, transfer: 0 };
    for (const p of closed) if (p.exitStyle in styles) styles[p.exitStyle as keyof typeof styles]++;
    const dominant = closed.length ? (Object.entries(styles).sort((a, b) => b[1] - a[1])[0]![0] as keyof typeof styles) : null;
    const verdict =
      closed.length < 3
        ? "Insufficient data"
        : dominant === "gradual"
          ? "Gradual distributor"
          : dominant === "transfer"
            ? "Moves tokens out rather than selling"
            : post.length >= 3 && soldEarly.length / post.length >= 0.5
              ? "Tends to sell early"
              : post.length >= 3 && wellTimed.length / post.length >= 0.5
                ? "Exits before declines"
                : "Single-transaction exits";
    out.push({
      key: "exitTiming",
      title: "Exit timing",
      verdict,
      summary:
        closed.length < 3
          ? "Too few closed positions to characterise exits."
          : `Of ${closed.length} closed positions, ${styles.gradual} were distributed over several sells (≥6h apart), ${styles.single} exited in one go and ${styles.transfer} were closed by transferring tokens out. ${post.length ? `Price 7 days after selling: rose ≥25% in ${soldEarly.length}/${post.length} cases, fell ≥15% in ${wellTimed.length}/${post.length}.` : "Post-exit prices unavailable."}`,
      metrics: [
        m("gradualShare", "Gradual exits", closed.length ? styles.gradual / closed.length : null, "pct"),
        m("singleShare", "Single exits", closed.length ? styles.single / closed.length : null, "pct"),
        m("soldEarlyRate", "Sold before a ≥25% rise", post.length ? soldEarly.length / post.length : null, "pct", "No post-exit prices"),
        m("wellTimedRate", "Sold before a ≥15% decline", post.length ? wellTimed.length / post.length : null, "pct", "No post-exit prices"),
        m("medianPostExit", "Median 7d move after exit", median(post.map((x) => x.change)), "pct", "No post-exit prices"),
      ],
      evidence: [...wellTimed.slice(0, 3), ...soldEarly.slice(0, 2)].map((x) => ev(x.t, `Sold ${x.t.token.symbol}; price ${pct(x.change)} over next 7d`, x.t.token.address)),
      confidence: conf(closed.length),
    });
  }

  /* 3. Accumulation */
  {
    const withBuys = positions.filter((p) => p.buys > 0);
    const acc = withBuys.filter((p) => p.accumulated);
    const s = i.scores.accumulation;
    out.push({
      key: "accumulation",
      title: "Accumulation",
      verdict: withBuys.length < 3 ? "Insufficient data" : acc.length / withBuys.length >= 0.4 ? "Builds positions over time" : acc.length ? "Occasionally scales in" : "Enters in a single buy",
      summary: withBuys.length < 3 ? "Too few positions." : `${acc.length} of ${withBuys.length} positions were built with three or more buys spread over at least 24 hours. Average buys per position: ${(withBuys.reduce((a, p) => a + p.buys, 0) / withBuys.length).toFixed(1)}.`,
      metrics: [
        m("accShare", "Accumulated positions", withBuys.length ? acc.length / withBuys.length : null, "pct"),
        m("medianSpan", "Median accumulation span", median(acc.map((p) => p.accumulationSpanHours)), "hours", "No accumulated positions"),
        m("score", "Accumulation score", s.value, "score", s.explanation),
      ],
      evidence: s.evidence,
      confidence: conf(withBuys.length),
    });
  }

  /* 4. Holding behaviour */
  {
    const h = closed.map((p) => p.avgHoldingSeconds).filter((x): x is number => x !== null);
    const med = median(h);
    const dominant = mt.holdingBuckets.reduce((a, b) => (b.count > a.count ? b : a), mt.holdingBuckets[0]!);
    const verdict = med === null ? "Insufficient data" : med < 3_600 ? "Minutes-scale holder" : med < DAY ? "Intraday holder" : med < 7 * DAY ? "Multi-day holder" : med < 60 * DAY ? "Multi-week holder" : "Long-term holder";
    const longest = [...closed].filter((p) => p.avgHoldingSeconds !== null).sort((a, b) => b.avgHoldingSeconds! - a.avgHoldingSeconds!)[0];
    const shortest = [...closed].filter((p) => p.avgHoldingSeconds !== null).sort((a, b) => a.avgHoldingSeconds! - b.avgHoldingSeconds!)[0];
    const pick = (p: Position | undefined, label: string) => {
      const t = p && trades.find((x) => x.positionId === p.id && x.side === "sell");
      return t ? [ev(t, `${label}: ${p!.token.symbol} held ${fmtDuration(p!.avgHoldingSeconds)}`, p!.token.address)] : [];
    };
    out.push({
      key: "holding",
      title: "Holding behaviour",
      verdict,
      summary: med === null ? "No closed positions to measure holding time." : `Median holding time across ${h.length} closed positions is ${fmtDuration(med)}; the most common range is ${dominant.bucket} (${dominant.count} positions). ${mt.openPositions} positions are still open.`,
      metrics: [m("medianHold", "Median holding", med, "seconds"), m("meanHold", "Mean holding", mt.avgHoldingSeconds.value, "seconds"), m("open", "Open positions", mt.openPositions, "count")],
      evidence: [...pick(longest, "Longest"), ...pick(shortest, "Shortest")],
      confidence: conf(h.length),
    });
  }

  /* 5. Position sizing */
  {
    const priced = buys.filter((t) => t.usdValue !== null && t.usdValue > 0);
    const sl = slope(priced.map((t) => ({ x: (t.timestamp - (priced[0]?.timestamp ?? 0)) / (30 * DAY), y: Math.log10(t.usdValue!) })));
    const half = Math.floor(priced.length / 2);
    const firstMed = median(priced.slice(0, half).map((t) => t.usdValue!));
    const secondMed = median(priced.slice(half).map((t) => t.usdValue!));
    const change = firstMed && secondMed ? secondMed / firstMed - 1 : null;
    const verdict = priced.length < 6 ? "Insufficient data" : change !== null && change >= 0.5 ? "Increasing position sizes" : change !== null && change <= -0.33 ? "Decreasing position sizes" : "Stable position sizes";
    const largest = [...priced].sort((a, b) => b.usdValue! - a.usdValue!).slice(0, 3);
    out.push({
      key: "sizing",
      title: "Position sizing",
      verdict,
      summary: priced.length < 6 ? "Fewer than six priced buys." : `Median buy was ${fmtUsd(firstMed)} in the earlier half of the history and ${fmtUsd(secondMed)} in the later half (${pct(change)}). Largest buy: ${fmtUsd(largest[0]?.usdValue)}.`,
      metrics: [
        m("medianBuy", "Median buy", mt.medianBuyUsd.value, "usd"),
        m("sizeChange", "Later vs earlier median buy", change, "pct"),
        m("trend", "Size trend (log₁₀ $/month)", sl, "ratio", "Needs ≥3 priced buys"),
      ],
      evidence: largest.map((t) => ev(t, `Bought ${fmtUsd(t.usdValue)} of ${t.token.symbol}`, t.token.address)),
      confidence: conf(priced.length, 6),
    });
  }

  /* 6. Consistency */
  {
    const s = i.scores.consistency;
    out.push({
      key: "consistency",
      title: "Strategy consistency",
      verdict: s.value === null ? "Insufficient data" : s.value >= 67 ? "Repeats a stable playbook" : s.value >= 40 ? "Partly repeatable" : "Changes approach often",
      summary: s.explanation,
      metrics: s.components.map((c) => m(c.key, c.label, c.value, "score", c.raw)),
      evidence: s.evidence,
      confidence: s.confidence,
    });
  }

  /* 7. Risk behaviour */
  {
    const hhi = mt.concentrationHhi.value;
    const top = mt.topTokenShare.value;
    const verdict = hhi === null ? "Insufficient data" : hhi >= 0.4 ? "Concentrated" : hhi >= 0.15 ? "Moderately concentrated" : "Diversified";
    const byToken = new Map<string, { usd: number; t: Trade }>();
    for (const t of buys) if (t.usdValue !== null) {
      const e = byToken.get(t.token.address);
      byToken.set(t.token.address, { usd: (e?.usd ?? 0) + t.usdValue, t: e?.t ?? t });
    }
    const topTokens = [...byToken.values()].sort((a, b) => b.usd - a.usd).slice(0, 3);
    out.push({
      key: "risk",
      title: "Risk & concentration",
      verdict,
      summary: hhi === null ? "No priced buys to measure capital allocation." : `Capital deployed across ${byToken.size} tokens. Concentration index (HHI) ${hhi.toFixed(2)}; the largest token took ${pct(top)} of buy volume.`,
      metrics: [m("hhi", "HHI (0 = spread, 1 = single token)", hhi, "ratio"), m("topShare", "Largest token share", top, "pct"), m("tokens", "Tokens traded", mt.tokensTraded, "count")],
      evidence: topTokens.map((x) => ev(x.t, `${x.t.token.symbol}: ${fmtUsd(x.usd)} bought in total`, x.t.token.address)),
      confidence: conf(buys.length, 3, 10, 30),
    });
  }

  /* 8. Activity change */
  {
    const last30 = trades.filter((t) => t.timestamp >= now - 30 * DAY);
    const prior90 = trades.filter((t) => t.timestamp < now - 30 * DAY && t.timestamp >= now - 120 * DAY);
    // Without history reaching back 120 days, the prior period is unknown, not empty.
    const baselineKnown = i.historyStart === undefined || (i.historyStart !== null && i.historyStart <= now - 120 * DAY);
    const ratio = baselineKnown && prior90.length ? last30.length / (prior90.length / 3) : null;
    const lastActiveDays = mt.lastActive ? (now - mt.lastActive) / DAY : null;
    const verdict =
      trades.length < 3
        ? "Insufficient data"
        : lastActiveDays !== null && lastActiveDays > 90
          ? "Dormant"
          : !baselineKnown
            ? "Baseline unavailable"
            : ratio === null
            ? last30.length
              ? "Recently reactivated"
              : "Inactive recently"
            : ratio >= 1.5
              ? "Becoming more active"
              : ratio <= 0.5
                ? "Becoming less active"
                : "Steady activity";
    out.push({
      key: "activityChange",
      title: "Activity change",
      verdict,
      summary: `${last30.length} trades in the last 30 days vs ${baselineKnown ? prior90.length : "an unknown number"} in the 90 days before (${!baselineKnown ? "the observed history is shorter than 120 days" : ratio === null ? "no baseline" : `${ratio.toFixed(1)}× the prior monthly rate`}). Last activity ${lastActiveDays === null ? "unknown" : `${lastActiveDays.toFixed(0)} days ago`}.`,
      metrics: [m("last30", "Trades, last 30d", last30.length, "count"), m("prior90", "Trades, prior 90d", baselineKnown ? prior90.length : null, "count", "Observed history is shorter than 120 days"), m("ratio", "Rate change", ratio, "ratio", baselineKnown ? "No trades in the prior 90 days" : "Observed history is shorter than 120 days")],
      evidence: last30.slice(-3).map((t) => ev(t, `${t.side === "buy" ? "Bought" : "Sold"} ${t.token.symbol}`, t.token.address)),
      confidence: conf(trades.length),
    });
  }

  return out;
}
