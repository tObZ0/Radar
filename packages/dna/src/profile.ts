import { classifyHistory } from "./classify";
import { summarizeDefi } from "./defi";
import { analyzeBehavior } from "./behavior";
import { analyzeEarlyEntries, entryPriceRequests, entryTrades, exitPriceRequests } from "./early";
import { classify } from "./labels";
import { markOpenPositions, runLedger, swapPriceRequests } from "./ledger";
import { computeMetrics } from "./metrics";
import { buildGraph } from "./relationships";
import { computeScores } from "./scores";
import { summarize } from "./narrative";
import { ENGINE_VERSION, type DnaProfile, type NeighborSnapshot, type PricePoint, type PriceRequest, type PriceSource, type WalletHistory } from "./types";
import { priceKey } from "./util";

export interface BuildOptions {
  now?: number;
  neighbors?: NeighborSnapshot[];
  onStage?: (stage: string) => void | Promise<void>;
}

function dedupe(reqs: PriceRequest[]): PriceRequest[] {
  const seen = new Set<string>();
  return reqs.filter((r) => {
    const k = priceKey(r.asset, r.timestamp);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Deterministic analysis: raw history + a price source → Wallet DNA profile.
 * No network access other than through `prices`. Missing prices degrade
 * individual metrics to "unavailable"; they are never filled in.
 */
export async function buildProfile(history: WalletHistory, prices: PriceSource, opts: BuildOptions = {}): Promise<DnaProfile> {
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  const warnings: string[] = [];
  const stage = async (s: string) => opts.onStage?.(s);

  await stage("classify");
  const cls = classifyHistory(history);

  const hist = new Map<string, PricePoint>();
  const fetchHistorical = async (reqs: PriceRequest[], what: string) => {
    const need = dedupe(reqs).filter((r) => !hist.has(priceKey(r.asset, r.timestamp)));
    if (!need.length) return;
    try {
      const got = await prices.historical(need, history.network);
      for (const [k, v] of got) hist.set(k, v);
    } catch (e) {
      warnings.push(`Historical prices for ${what} unavailable: ${(e as Error).message}`);
    }
  };
  const lookup = (asset: string, ts: number) => hist.get(priceKey(asset, ts));

  await stage("price-enrichment");
  await fetchHistorical(swapPriceRequests(cls.swaps), "swap valuation");

  await stage("trading-metrics");
  const ledger = runLedger(cls.swaps, cls.txs, lookup);
  const entries = entryTrades(ledger.positions, ledger.trades);
  await fetchHistorical([...entryPriceRequests(entries, now), ...exitPriceRequests(ledger.trades, now)], "entry/exit analysis");

  const tokens = [...new Set(entries.map((t) => t.token.address))];
  let firstRecorded = new Map<string, number>();
  if (prices.firstRecorded && tokens.length) {
    try {
      firstRecorded = await prices.firstRecorded(tokens, history.network);
    } catch (e) {
      warnings.push(`Token first-price data unavailable: ${(e as Error).message}`);
    }
  }
  let volumeChange = new Map<string, number>();
  if (prices.volumeChange && entries.length) {
    try {
      volumeChange = await prices.volumeChange(entries.map((t) => ({ asset: t.token.address, timestamp: t.timestamp })), history.network);
    } catch (e) {
      warnings.push(`Volume history unavailable: ${(e as Error).message}`);
    }
  }
  const openTokens = [...new Set(ledger.positions.filter((p) => p.status === "open").map((p) => p.token.address))];
  if (openTokens.length) {
    try {
      markOpenPositions(ledger.positions, await prices.current(openTokens, history.network));
    } catch (e) {
      warnings.push(`Current prices unavailable; unrealized PnL not estimated: ${(e as Error).message}`);
    }
  }

  await stage("behavioral-patterns");
  const metrics = computeMetrics(cls.txs, ledger.trades, ledger.positions, history.coverage);
  const early = analyzeEarlyEntries(ledger.positions, ledger.trades, { historical: lookup, firstRecorded, volumeChange, now });
  const scores = computeScores({ metrics, positions: ledger.positions, trades: ledger.trades, early, coverage: history.coverage, now });
  const behavior = analyzeBehavior({ metrics, positions: ledger.positions, trades: ledger.trades, early, scores, historical: lookup, now, historyStart: history.coverage.complete ? metrics.firstSeen : history.coverage.oldestTimestamp });
  const classifications = classify({ metrics, scores, early, positions: ledger.positions, trades: ledger.trades, now });
  const relationships = buildGraph(history, cls.txs, ledger.trades, lookup, opts.neighbors);

  if (metrics.totalTxs >= 200 && metrics.swaps / metrics.totalTxs < 0.02)
    warnings.push(`Only ${metrics.swaps} of ${metrics.totalTxs} transactions are swaps. This looks like a payment, exchange, bridge or contract-operator wallet rather than a trader, so trading scores and labels describe very little of its behaviour.`);
  if (!history.coverage.complete) warnings.push("Only the most recent part of this wallet's history was retrieved; first-seen date is a lower bound and older trades are not included.");
  if (history.coverage.internalUnavailable) warnings.push("Internal transactions were unavailable; native ETH received from contracts (e.g. sells paid in ETH) may be missing.");
  const routed = ledger.trades.filter((t) => t.side === "sell" && t.proceedsTo);
  if (routed.length) {
    const by = new Map<string, number>();
    for (const t of routed) by.set(t.proceedsTo!, (by.get(t.proceedsTo!) ?? 0) + 1);
    const [top, n] = [...by.entries()].sort((a, b) => b[1] - a[1])[0]!;
    warnings.push(`${routed.length} sells paid their proceeds to another address instead of this wallet (${n} to ${top}${by.size > 1 ? `, ${by.size - 1} other recipient${by.size > 2 ? "s" : ""}` : ""}). This is typical of trading bots and of wallets operated together; PnL counts those proceeds as this wallet's.`);
  }
  if (ledger.unmatchedSells) warnings.push(`${ledger.unmatchedSells} sells exceeded the reconstructed holdings (tokens acquired outside the retrieved history); their PnL is unavailable.`);
  if (ledger.skippedSwaps) warnings.push(`${ledger.skippedSwaps} multi-token swaps could not be attributed to single trades and were excluded.`);
  if (cls.spoofTokens.length) warnings.push(`Transfers of ${cls.spoofTokens.length} look-alike token${cls.spoofTokens.length === 1 ? "" : "s"} imitating ${history.network.nativeSymbol} or stablecoin symbols were ignored. These are address-poisoning scams: never copy an address from this wallet's history without checking every character.`);
  if (cls.unknownDecimalsTokens.length) warnings.push(`${cls.unknownDecimalsTokens.length} tokens without decimals metadata were excluded.`);
  if (metrics.pricedTradeShare < 0.8 && ledger.trades.length) warnings.push(`${Math.round((1 - metrics.pricedTradeShare) * 100)}% of trades could not be priced in USD.`);

  await stage("profile");
  const profile: DnaProfile = {
    engineVersion: ENGINE_VERSION,
    wallet: history.wallet.toLowerCase(),
    network: history.network,
    generatedAt: now,
    dataMode: history.network.demo ? "demo" : "live",
    priceSource: prices.name,
    metrics,
    defi: summarizeDefi(cls.txs),
    scores,
    classifications,
    behavior,
    early,
    positions: ledger.positions,
    trades: ledger.trades,
    relationships,
    summary: [],
    quality: { coverage: history.coverage, pricedTradeShare: metrics.pricedTradeShare, unmatchedSells: ledger.unmatchedSells, unknownDecimalsTokens: cls.unknownDecimalsTokens, warnings },
    recentActivity: [...cls.txs].reverse().slice(0, 100),
  };
  profile.summary = summarize(profile);
  return profile;
}
