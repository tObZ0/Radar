import type { ActivityPoint, ClassifiedTx, Coverage, MetricValue, Position, Trade, WalletMetrics } from "./types";
import { DAY, dayKey, mean, median, monthKey } from "./util";

export const HOLDING_BUCKETS: { bucket: string; minSeconds: number; maxSeconds: number | null }[] = [
  { bucket: "< 1h", minSeconds: 0, maxSeconds: 3_600 },
  { bucket: "1h – 1d", minSeconds: 3_600, maxSeconds: DAY },
  { bucket: "1 – 7d", minSeconds: DAY, maxSeconds: 7 * DAY },
  { bucket: "7 – 30d", minSeconds: 7 * DAY, maxSeconds: 30 * DAY },
  { bucket: "30 – 180d", minSeconds: 30 * DAY, maxSeconds: 180 * DAY },
  { bucket: "> 180d", minSeconds: 180 * DAY, maxSeconds: null },
];

const mv = (key: string, label: string, value: number | null, unit: MetricValue["unit"], reason?: string): MetricValue => ({
  key,
  label,
  value: value !== null && Number.isFinite(value) ? value : null,
  unit,
  ...(value === null || !Number.isFinite(value) ? { reason: reason ?? "Not enough data" } : reason ? { reason } : {}),
});

export function computeMetrics(txs: ClassifiedTx[], trades: Trade[], positions: Position[], coverage: Coverage): WalletMetrics {
  const meaningful = txs.filter((t) => t.initiatedByWallet || t.category === "swap");
  const times = txs.map((t) => t.timestamp).filter((t) => t > 0);
  const firstSeen = times.length ? Math.min(...times) : null;
  const lastActive = meaningful.length ? Math.max(...meaningful.map((t) => t.timestamp)) : times.length ? Math.max(...times) : null;

  const buys = trades.filter((t) => t.side === "buy");
  const sells = trades.filter((t) => t.side === "sell");
  const closed = positions.filter((p) => p.status === "closed");
  const open = positions.filter((p) => p.status === "open");
  const closedKnown = closed.filter((p) => p.realizedPnlUsd !== null);

  // Realised PnL: every position with sells whose PnL could be computed.
  const withSells = positions.filter((p) => p.sells > 0);
  const realizedKnown = withSells.filter((p) => p.realizedPnlUsd !== null);
  const realized = realizedKnown.length ? realizedKnown.reduce((a, p) => a + p.realizedPnlUsd!, 0) : null;
  const realizedReason =
    realized === null
      ? withSells.length
        ? "No sell could be matched to a priced cost basis"
        : "No token sells observed"
      : realizedKnown.length < withSells.length
        ? `${withSells.length - realizedKnown.length} of ${withSells.length} positions excluded (unpriced trade or no cost basis)`
        : undefined;

  const unrealKnown = open.filter((p) => p.unrealizedPnlUsd !== null);
  const unrealized = unrealKnown.length ? unrealKnown.reduce((a, p) => a + p.unrealizedPnlUsd!, 0) : null;
  const unrealReason =
    unrealized === null
      ? open.length
        ? "Open positions lack a current price or cost basis"
        : "No open positions"
      : unrealKnown.length < open.length
        ? `${open.length - unrealKnown.length} of ${open.length} open positions excluded (no current price or cost basis). Estimate.`
        : "Estimate at current market price";

  const wins = closedKnown.filter((p) => p.realizedPnlUsd! > 0).length;
  const winRate = closedKnown.length ? wins / closedKnown.length : null;

  const holds = closed.map((p) => p.avgHoldingSeconds).filter((x): x is number => x !== null);
  const tradeTimes = trades.map((t) => t.timestamp);
  const spanWeeks = tradeTimes.length ? Math.max(1, (Math.max(...tradeTimes) - Math.min(...tradeTimes)) / (7 * DAY)) : null;

  const pricedBuys = buys.filter((t) => t.usdValue !== null);
  const pricedSells = sells.filter((t) => t.usdValue !== null);
  const buyUsd = pricedBuys.reduce((a, t) => a + t.usdValue!, 0);
  const sellUsd = pricedSells.reduce((a, t) => a + t.usdValue!, 0);

  const grossProfit = closedKnown.filter((p) => p.realizedPnlUsd! > 0).reduce((a, p) => a + p.realizedPnlUsd!, 0);
  const grossLoss = -closedKnown.filter((p) => p.realizedPnlUsd! < 0).reduce((a, p) => a + p.realizedPnlUsd!, 0);
  const profitFactor = closedKnown.length >= 3 ? (grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : null) : null;

  const byToken = new Map<string, number>();
  for (const t of pricedBuys) byToken.set(t.token.address, (byToken.get(t.token.address) ?? 0) + t.usdValue!);
  const hhi = buyUsd > 0 ? [...byToken.values()].reduce((a, v) => a + (v / buyUsd) ** 2, 0) : null;
  const top = buyUsd > 0 ? Math.max(...byToken.values()) / buyUsd : null;

  const hourOfDay = new Array(24).fill(0) as number[];
  for (const t of trades) hourOfDay[new Date(t.timestamp * 1000).getUTCHours()]!++;

  const series = (keyFn: (ts: number) => string): ActivityPoint[] => {
    const m = new Map<string, ActivityPoint>();
    const get = (k: string) => m.get(k) ?? m.set(k, { period: k, txs: 0, swaps: 0, buys: 0, sells: 0, buyUsd: 0, sellUsd: 0 }).get(k)!;
    for (const t of meaningful) {
      const p = get(keyFn(t.timestamp));
      p.txs++;
      if (t.category === "swap") p.swaps++;
    }
    for (const t of trades) {
      const p = get(keyFn(t.timestamp));
      if (t.side === "buy") {
        p.buys++;
        p.buyUsd += t.usdValue ?? 0;
      } else {
        p.sells++;
        p.sellUsd += t.usdValue ?? 0;
      }
    }
    return [...m.values()].sort((a, b) => a.period.localeCompare(b.period));
  };

  const activeDays = new Set(meaningful.map((t) => dayKey(t.timestamp))).size;
  const pricedTradeShare = trades.length ? trades.filter((t) => t.usdValue !== null).length / trades.length : 0;

  return {
    firstSeen,
    firstSeenIsLowerBound: !coverage.complete,
    lastActive,
    totalTxs: txs.length,
    walletSentTxs: txs.filter((t) => t.initiatedByWallet).length,
    activeDays,
    swaps: txs.filter((t) => t.category === "swap").length,
    buys: buys.length,
    sells: sells.length,
    tokensTraded: new Set(trades.map((t) => t.token.address)).size,
    realizedPnlUsd: mv("realizedPnl", "Realized PnL", realized, "usd", realizedReason),
    unrealizedPnlUsd: mv("unrealizedPnl", "Unrealized PnL (est.)", unrealized, "usd", unrealReason),
    winRate: mv("winRate", "Win rate", winRate, "pct", winRate === null ? "No closed positions with known PnL" : `${wins} of ${closedKnown.length} closed positions profitable`),
    avgHoldingSeconds: mv("avgHolding", "Average holding", mean(holds), "seconds", holds.length ? undefined : "No closed positions"),
    medianHoldingSeconds: mv("medianHolding", "Median holding", median(holds), "seconds", holds.length ? undefined : "No closed positions"),
    tradesPerWeek: mv("tradesPerWeek", "Trades per week", spanWeeks ? trades.length / spanWeeks : null, "per-week", trades.length ? undefined : "No trades"),
    medianBuyUsd: mv("medianBuy", "Median buy size", median(pricedBuys.map((t) => t.usdValue!)), "usd", pricedBuys.length ? undefined : "No priced buys"),
    totalBuyUsd: mv("totalBuy", "Bought (priced)", pricedBuys.length ? buyUsd : null, "usd", pricedBuys.length ? undefined : "No priced buys"),
    totalSellUsd: mv("totalSell", "Sold (priced)", pricedSells.length ? sellUsd : null, "usd", pricedSells.length ? undefined : "No priced sells"),
    profitFactor: mv("profitFactor", "Profit factor", profitFactor === Infinity ? null : profitFactor, "ratio", profitFactor === Infinity ? "No losing positions" : closedKnown.length < 3 ? "Needs ≥ 3 closed positions" : undefined),
    concentrationHhi: mv("hhi", "Concentration (HHI)", hhi, "ratio"),
    topTokenShare: mv("topTokenShare", "Largest token share", top, "pct"),
    closedPositions: closed.length,
    openPositions: open.length,
    pricedTradeShare,
    holdingBuckets: HOLDING_BUCKETS.map((b) => ({ ...b, count: holds.filter((h) => h >= b.minSeconds && (b.maxSeconds === null || h < b.maxSeconds)).length })),
    hourOfDay,
    monthly: series(monthKey),
    daily: series(dayKey).slice(-365),
  };
}

