import type { Confidence, Coverage, EarlyEntryReport, EvidenceRef, Position, Score, ScoreComponent, ScoreKey, Trade, WalletMetrics } from "./types";
import { DAY, cv, fmtDuration, fmtUsd, median, pct, scale, shrink, stdev } from "./util";

const comp = (key: string, label: string, value: number | null, weight: number, raw: string): ScoreComponent => ({
  key,
  label,
  value: value === null || !Number.isFinite(value) ? null : Math.round(value),
  weight,
  raw,
});

export function confidenceFor(n: number, coverage: number, complete: boolean, minN: number): Confidence {
  if (n < minN) return "insufficient";
  let level: Confidence = n >= 30 && coverage >= 0.75 ? "high" : n >= 10 && coverage >= 0.5 ? "medium" : "low";
  if (!complete && level === "high") level = "medium";
  return level;
}

function combine(
  key: ScoreKey,
  label: string,
  components: ScoreComponent[],
  n: number,
  minN: number,
  history: Coverage,
  method: string,
  explain: (v: number) => string,
  evidence: EvidenceRef[],
  shrinkK: number | null = 10,
): Score {
  const avail = components.filter((c) => c.value !== null);
  const coverage = components.length ? avail.length / components.length : 0;
  const tw = avail.reduce((a, c) => a + c.weight, 0);
  const raw = tw > 0 ? avail.reduce((a, c) => a + c.value! * c.weight, 0) / tw : null;
  const confidence = confidenceFor(n, coverage, history.complete, minN);
  const value = raw === null || confidence === "insufficient" ? null : Math.round(shrinkK ? shrink(raw, n, shrinkK) : raw);
  return {
    key,
    label,
    value,
    confidence,
    coverage,
    sampleSize: n,
    explanation:
      value === null
        ? `Not scored: needs at least ${minN} qualifying observations (found ${n}).`
        : explain(value) + (history.complete ? "" : " Based on the portion of history retrieved; older activity was not analysed."),
    method,
    components,
    evidence,
  };
}

const band = (v: number, hi: string, mid: string, lo: string) => (v >= 67 ? hi : v >= 40 ? mid : lo);

export interface ScoreInputs {
  metrics: WalletMetrics;
  positions: Position[];
  trades: Trade[];
  early: EarlyEntryReport;
  coverage: Coverage;
  now: number;
}

export function computeScores(i: ScoreInputs): Record<ScoreKey, Score> {
  const { metrics: m, positions, trades, early, coverage, now } = i;
  const closed = positions.filter((p) => p.status === "closed");
  const closedKnown = closed.filter((p) => p.realizedPnlUsd !== null);
  const ev = (t: { hash: string; timestamp: number }, label: string, token?: string): EvidenceRef => ({ hash: t.hash, timestamp: t.timestamp, label, token });
  const sellOf = (p: Position) => trades.find((t) => t.positionId === p.id && t.side === "sell");

  /* Profitability */
  const rois = closedKnown.map((p) => p.realizedRoi).filter((x): x is number => x !== null);
  const pf = m.profitFactor.value;
  const totalBuy = m.totalBuyUsd.value;
  const realized = m.realizedPnlUsd.value;
  const byPnl = [...closedKnown].sort((a, b) => b.realizedPnlUsd! - a.realizedPnlUsd!);
  const profitability = combine(
    "profitability",
    "Profitability",
    [
      comp("winRate", "Win rate", m.winRate.value === null ? null : scale(m.winRate.value, 0.2, 0.8), 0.3, pct(m.winRate.value)),
      comp("medianRoi", "Median realized ROI", rois.length ? scale(median(rois)!, -0.5, 1) : null, 0.25, pct(median(rois))),
      comp("profitFactor", "Profit factor", pf === null ? (m.profitFactor.reason === "No losing positions" ? 100 : null) : scale(pf, 0.5, 3), 0.25, pf === null ? m.profitFactor.reason ?? "n/a" : pf.toFixed(2)),
      comp("returnOnVolume", "Realized PnL / capital deployed", realized !== null && totalBuy ? scale(realized / totalBuy, -0.3, 0.5) : null, 0.2, realized !== null && totalBuy ? pct(realized / totalBuy, 1) : "n/a"),
    ],
    closedKnown.length,
    3,
    coverage,
    "Weighted mean of win rate (20%→0, 80%→100), median ROI (−50%→0, +100%→100), profit factor (0.5→0, 3→100) and realized PnL over capital deployed (−30%→0, +50%→100), shrunk toward 50 by sample size: 50 + (raw−50)·n/(n+10), n = closed positions with known PnL.",
    (v) => `${band(v, "Strong", "Mixed", "Weak")} realized results: ${pct(m.winRate.value)} of ${closedKnown.length} closed positions were profitable, net realized ${fmtUsd(realized)}.`,
    [...byPnl.slice(0, 3), ...byPnl.slice(-2)].map((p) => sellOf(p)).filter((t): t is Trade => Boolean(t)).map((t) => ev(t, `Sell ${t.token.symbol}: ${fmtUsd(t.realizedPnlUsd)} realized`, t.token.address)),
  );

  /* Early entry */
  const aged = early.entries.filter((e) => e.tokenAgeAtEntrySeconds !== null);
  const evaluated = early.entries.filter((e) => (e.change30d ?? e.change7d) !== null);
  const earlyHits = evaluated.filter((e) => e.early && e.hit);
  const earlyEntry = combine(
    "earlyEntry",
    "Early Entry",
    [
      comp("earlyShare", "Entries within 14d of first market price", aged.length ? scale(aged.filter((e) => e.early).length / aged.length, 0, 0.6) : null, 0.25, aged.length ? `${aged.filter((e) => e.early).length}/${aged.length}` : "token age unavailable"),
      comp("hitRate", "Entries followed by ≥ +50% within 30d", early.hitRate === null ? null : scale(early.hitRate, 0.05, 0.6), 0.3, early.hitRate === null ? "n/a" : `${early.hits}/${early.evaluated}`),
      comp("earlyHitRate", "Early entries that were hits", evaluated.length ? scale(earlyHits.length / evaluated.length, 0, 0.4) : null, 0.25, evaluated.length ? `${earlyHits.length}/${evaluated.length}` : "n/a"),
      comp("medianForward", "Median 30d change after entry", early.medianChange30d === null ? null : scale(early.medianChange30d, -0.3, 1), 0.2, pct(early.medianChange30d)),
    ],
    evaluated.length,
    3,
    coverage,
    "Weighted mean of: share of entries within 14 days of the token's first recorded market price (0→0, 60%→100); share of entries followed by a ≥50% market price rise within 30 days (5%→0, 60%→100); share of entries that were both early and hits (0→0, 40%→100); median 30-day price change after entry (−30%→0, +100%→100). Shrunk toward 50: n/(n+8), n = entries with forward price data. Subsequent volume change is used only when the market data source provides it.",
    (v) =>
      `${band(v, "Repeatedly early", "Occasionally early", "Rarely early")}: ${early.hits} of ${early.evaluated} evaluated entries were followed by a ≥50% price rise within 30 days; ${earlyHits.length} of them came within 14 days of the token's first recorded price. Past entries do not predict future results.`,
    early.entries
      .filter((e) => e.hit || e.early)
      .sort((a, b) => (b.change30d ?? b.change7d ?? -1) - (a.change30d ?? a.change7d ?? -1))
      .slice(0, 5)
      .map((e) => ev(e, `Entry ${e.token.symbol}${e.tokenAgeAtEntrySeconds !== null ? `, token age ${fmtDuration(e.tokenAgeAtEntrySeconds)}` : ""}, ${pct(e.change30d ?? e.change7d)} after`, e.token.address)),
    8,
  );

  /* Discipline */
  const buyUsd = trades.filter((t) => t.side === "buy" && t.usdValue !== null).map((t) => t.usdValue!);
  const sizeCv = cv(buyUsd);
  const winners = closedKnown.filter((p) => p.realizedPnlUsd! > 0 && p.avgHoldingSeconds !== null);
  const losers = closedKnown.filter((p) => p.realizedPnlUsd! < 0 && p.avgHoldingSeconds !== null);
  const holdRatio = winners.length >= 2 && losers.length >= 2 ? median(losers.map((p) => p.avgHoldingSeconds!))! / Math.max(1, median(winners.map((p) => p.avgHoldingSeconds!))!) : null;
  const gradualShare = closed.length ? closed.filter((p) => p.exitStyle === "gradual").length / closed.length : null;
  const worst = rois.length ? Math.min(...rois) : null;
  const tradesPerActiveDay = m.activeDays ? trades.length / m.activeDays : null;
  const worstPos = closedKnown.find((p) => p.realizedRoi === worst);
  const discipline = combine(
    "discipline",
    "Trading Discipline",
    [
      comp("sizing", "Position-size stability", sizeCv === null ? null : scale(sizeCv, 2, 0.3), 0.25, sizeCv === null ? "n/a" : `CV ${sizeCv.toFixed(2)}`),
      comp("lossCutting", "Cuts losers faster than winners", holdRatio === null ? null : scale(holdRatio, 2, 0.5), 0.25, holdRatio === null ? "needs ≥2 winners and ≥2 losers" : `loser/winner hold ratio ${holdRatio.toFixed(2)}`),
      comp("scaledExits", "Planned (gradual) exits", gradualShare === null ? null : scale(gradualShare, 0, 0.4), 0.15, pct(gradualShare)),
      comp("drawdown", "Worst realized loss", worst === null ? null : scale(worst, -0.9, -0.2), 0.2, pct(worst)),
      comp("overtrading", "Trade pacing", tradesPerActiveDay === null ? null : scale(tradesPerActiveDay, 20, 3), 0.15, tradesPerActiveDay === null ? "n/a" : `${tradesPerActiveDay.toFixed(1)} trades / active day`),
    ],
    closed.length,
    3,
    coverage,
    "Weighted mean of: coefficient of variation of buy sizes (2.0→0, 0.3→100); median holding of losing ÷ winning positions (2.0→0, 0.5→100); share of closed positions exited gradually over ≥6h (0→0, 40%→100); worst realized ROI (−90%→0, −20%→100); trades per active day (20→0, 3→100). Shrunk toward 50 by closed positions: n/(n+10).",
    (v) => `${band(v, "Disciplined", "Moderately disciplined", "Undisciplined")} execution${holdRatio !== null ? `; losing positions are held ${holdRatio.toFixed(1)}× as long as winners` : ""}${sizeCv !== null ? `; buy-size variation CV ${sizeCv.toFixed(2)}` : ""}.`,
    worstPos ? [sellOf(worstPos)].filter((t): t is Trade => Boolean(t)).map((t) => ev(t, `Worst exit: ${t.token.symbol} ${pct(worst)}`, t.token.address)) : [],
  );

  /* Accumulation */
  const bought = positions.filter((p) => p.buys > 0);
  const accShare = bought.length ? bought.filter((p) => p.accumulated).length / bought.length : null;
  const avgBuys = bought.length ? bought.reduce((a, p) => a + p.buys, 0) / bought.length : null;
  const recentAcc = positions.filter((p) => p.status === "open" && trades.filter((t) => t.positionId === p.id && t.side === "buy" && t.timestamp >= now - 30 * DAY).length >= 2 && !trades.some((t) => t.positionId === p.id && t.side === "sell" && t.timestamp >= now - 30 * DAY));
  const accumulation = combine(
    "accumulation",
    "Accumulation",
    [
      comp("accShare", "Positions built over ≥3 buys across ≥24h", accShare === null ? null : scale(accShare, 0, 0.5), 0.45, pct(accShare)),
      comp("buysPerPosition", "Average buys per position", avgBuys === null ? null : scale(avgBuys, 1, 4), 0.35, avgBuys === null ? "n/a" : avgBuys.toFixed(1)),
      comp("activeAccumulation", "Positions being accumulated in the last 30d", scale(recentAcc.length, 0, 3), 0.2, `${recentAcc.length}`),
    ],
    bought.length,
    3,
    coverage,
    "Weighted mean of: share of positions built with ≥3 buys spanning ≥24h before the first sell (0→0, 50%→100); average buys per position (1→0, 4→100); open positions with ≥2 buys and no sells in the last 30 days (0→0, 3→100). Shrunk toward 50 by positions: n/(n+10).",
    (v) => `${band(v, "Strong accumulator", "Mixed entry style", "Single-shot entries")}: ${pct(accShare)} of positions were built over several buys${recentAcc.length ? `; currently accumulating ${recentAcc.map((p) => p.token.symbol).join(", ")}` : ""}.`,
    bought
      .filter((p) => p.accumulated)
      .slice(-5)
      .map((p) => {
        const t = trades.find((x) => x.positionId === p.id && x.side === "buy")!;
        return ev(t, `${p.token.symbol}: ${p.buys} buys over ${fmtDuration(p.accumulationSpanHours * 3600)}`, p.token.address);
      }),
  );

  /* Activity */
  const lastActiveDays = m.lastActive ? (now - m.lastActive) / DAY : null;
  const observedDays = m.firstSeen && m.lastActive ? Math.max(1, (m.lastActive - m.firstSeen) / DAY) : null;
  const last30 = trades.filter((t) => t.timestamp >= now - 30 * DAY).length;
  const prior90 = trades.filter((t) => t.timestamp < now - 30 * DAY && t.timestamp >= now - 120 * DAY).length;
  // The prior-90-day rate is only known if the observed history reaches back 120 days
  // (complete history: since first seen; truncated: since the oldest retrieved record).
  const observedFrom = coverage.complete ? m.firstSeen : coverage.oldestTimestamp;
  const reaches120 = observedFrom !== null && observedFrom <= now - 120 * DAY;
  const trend = !reaches120 ? null : prior90 > 0 ? last30 / (prior90 / 3) : last30 > 0 ? 2 : null;
  const recent = [...trades].sort((a, b) => b.timestamp - a.timestamp).slice(0, 3);
  const activity = combine(
    "activity",
    "Activity",
    [
      comp("tradesPerWeek", "Trades per week", m.tradesPerWeek.value === null ? null : scale(m.tradesPerWeek.value, 0, 15), 0.3, m.tradesPerWeek.value === null ? "n/a" : m.tradesPerWeek.value.toFixed(1)),
      comp("activeRatio", "Active days / observed days", observedDays ? scale(m.activeDays / observedDays, 0, 0.3) : null, 0.2, observedDays ? pct(m.activeDays / observedDays, 1) : "n/a"),
      comp("recency", "Days since last activity", lastActiveDays === null ? null : scale(lastActiveDays, 90, 0), 0.3, lastActiveDays === null ? "n/a" : `${lastActiveDays.toFixed(0)}d`),
      comp("trend", "Last 30d vs prior 90d trade rate", trend === null ? null : scale(trend, 0.25, 2), 0.2, trend === null ? (reaches120 ? "no trades in the last 120d" : "observed history shorter than 120d") : `${trend.toFixed(2)}×`),
    ],
    m.activeDays,
    1,
    coverage,
    "Weighted mean of: trades per week over the trading span (0→0, 15→100); active days ÷ observed days (0→0, 30%→100); days since last activity (90→0, 0→100); trade rate in the last 30 days vs the monthly average of the prior 90 days (0.25×→0, 2×→100; not scored when the observed history is shorter than 120 days). Not shrunk: it describes observed activity directly.",
    (v) => `${band(v, "Highly active", "Moderately active", "Low activity")}: ${m.activeDays} active days, last activity ${lastActiveDays === null ? "unknown" : `${lastActiveDays.toFixed(0)} days ago`}${trend !== null ? `, recent trade rate ${trend.toFixed(1)}× its prior average` : ""}.`,
    recent.map((t) => ev(t, `${t.side === "buy" ? "Bought" : "Sold"} ${t.token.symbol}`, t.token.address)),
    null,
  );

  /* Consistency */
  // Window length adapts to the observed trading span: the longest of quarter, month,
  // week or day that still gives at least three windows (retrieved histories of
  // active wallets often cover only weeks).
  const tTimes = trades.map((t) => t.timestamp);
  const span = tTimes.length ? Math.max(...tTimes) - Math.min(...tTimes) : 0;
  const WINDOWS = [
    { name: "quarter", len: 91 * DAY },
    { name: "month", len: 30 * DAY },
    { name: "week", len: 7 * DAY },
    { name: "day", len: DAY },
  ];
  const win = WINDOWS.find((w) => span >= 3 * w.len) ?? WINDOWS[WINDOWS.length - 1]!;
  const windows = new Map<number, Trade[]>();
  for (const t of trades) {
    const k = Math.floor(t.timestamp / win.len);
    windows.set(k, [...(windows.get(k) ?? []), t]);
  }
  const wins = [...windows.values()].filter((w) => w.length >= 3);
  const holdByWindow = wins.map((w) => median(w.filter((t) => t.side === "sell" && t.holdingSeconds !== null).map((t) => Math.log10(Math.max(60, t.holdingSeconds!))))).filter((x): x is number => x !== null);
  const sizeByWindow = wins.map((w) => median(w.filter((t) => t.side === "buy" && t.usdValue !== null).map((t) => t.usdValue!))).filter((x): x is number => x !== null);
  const holdStd = holdByWindow.length >= 2 ? stdev(holdByWindow) : null;
  const sizeCvW = sizeByWindow.length >= 2 ? cv(sizeByWindow) : null;
  const styles = closed.map((p) => p.exitStyle);
  const dominant = styles.length ? Math.max(...["single", "gradual", "transfer"].map((s) => styles.filter((x) => x === s).length)) / styles.length : null;
  const tradeDays = [...new Set(trades.map((t) => Math.floor(t.timestamp / DAY)))].sort((a, b) => a - b);
  const gaps = tradeDays.slice(1).map((d, idx) => d - tradeDays[idx]!);
  const gapCv = cv(gaps);
  const consistency = combine(
    "consistency",
    "Wallet Consistency",
    [
      comp("holdingStability", `Holding style stable across ${win.name}s`, holdStd === null ? null : scale(holdStd, 1, 0.1), 0.3, holdStd === null ? `needs ≥2 ${win.name}s with sells` : `σ(log₁₀ hold) ${holdStd.toFixed(2)}`),
      comp("sizeStability", `Position size stable across ${win.name}s`, sizeCvW === null ? null : scale(sizeCvW, 1.5, 0.2), 0.25, sizeCvW === null ? `needs ≥2 ${win.name}s with priced buys` : `CV ${sizeCvW.toFixed(2)}`),
      comp("exitRepetition", "Repeats the same exit style", dominant === null ? null : scale(dominant, 0.34, 0.9), 0.25, pct(dominant)),
      comp("cadence", "Regular trading cadence", gapCv === null ? null : scale(gapCv, 3, 0.5), 0.2, gapCv === null ? "n/a" : `gap CV ${gapCv.toFixed(2)}`),
    ],
    closed.length,
    5,
    coverage,
    "Trades are grouped into windows of a quarter, month, week or day: the longest that gives at least three windows over the trading span (windows with ≥3 trades count). Weighted mean of: std-dev of each window's median log₁₀ holding time (1.0→0, 0.1→100); CV of each window's median buy size (1.5→0, 0.2→100); share of closed positions using the most common exit style (34%→0, 90%→100); CV of gaps between trading days (3→0, 0.5→100). Shrunk toward 50 by closed positions: n/(n+10).",
    (v) => `${band(v, "Highly consistent", "Somewhat consistent", "Inconsistent")} strategy across ${wins.length} active ${win.name}s${dominant !== null ? `; ${pct(dominant)} of exits follow the same style` : ""}.`,
    [],
  );

  return { profitability, earlyEntry, discipline, accumulation, activity, consistency };
}
