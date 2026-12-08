import { isQuote } from "./classify";
import type { AssetRef, ClassifiedTx, ExitStyle, Position, PricePoint, PriceRequest, Swap, Trade } from "./types";
import { HOUR, weightedMean } from "./util";

export type PriceLookup = (asset: string, ts: number) => PricePoint | undefined;

/** Price requests needed to value every swap (native legs, and both legs of token↔token swaps). */
export function swapPriceRequests(swaps: Swap[]): PriceRequest[] {
  const out: PriceRequest[] = [];
  for (const s of swaps) {
    const legs = [...s.sold, ...s.bought];
    if (legs.some((l) => l.asset.kind === "native" || l.asset.kind === "wrapped-native")) out.push({ asset: "native", timestamp: s.timestamp });
    if (!legs.some((l) => isQuote(l.asset))) for (const l of legs) out.push({ asset: l.asset.address, timestamp: s.timestamp });
  }
  return out;
}

function quoteUsd(a: AssetRef, amount: number, ts: number, price: PriceLookup): { usd: number; basis: "stable-leg" | "native-leg"; source: string } | null {
  if (a.kind === "stable") return { usd: amount, basis: "stable-leg", source: "stablecoin=$1" };
  if (a.kind === "native" || a.kind === "wrapped-native") {
    const p = price("native", ts);
    return p ? { usd: amount * p.usd, basis: "native-leg", source: p.source } : null;
  }
  return null;
}

interface RawTrade {
  hash: string;
  timestamp: number;
  side: "buy" | "sell";
  token: AssetRef;
  amount: number;
  counterAsset: AssetRef;
  counterAmount: number;
  usdValue: number | null;
  priceBasis: Trade["priceBasis"];
  priceSource: string | null;
  proceedsTo?: string;
}

/**
 * Step 2: turn swaps into token trades. Quote assets (native, wrapped native,
 * registered stablecoins) are the unit of account; they are not traded
 * positions themselves.
 *   quote → token : BUY token, valued by the quote leg
 *   token → quote : SELL token, valued by the quote leg
 *   token → token : SELL + BUY, valued by whichever leg has a market price
 *   quote → quote : rotation, no trade
 * Swaps with several non-quote tokens on one side are not split (their
 * individual values cannot be attributed) and are skipped.
 */
export function swapsToTrades(swaps: Swap[], price: PriceLookup): { trades: RawTrade[]; skipped: number } {
  const trades: RawTrade[] = [];
  let skipped = 0;
  for (const s of swaps) {
    const soldQ = s.sold.filter((d) => isQuote(d.asset));
    const soldT = s.sold.filter((d) => !isQuote(d.asset));
    const boughtQ = s.bought.filter((d) => isQuote(d.asset));
    const boughtT = s.bought.filter((d) => !isQuote(d.asset));

    const valueQuotes = (legs: typeof soldQ) => {
      let usd = 0;
      let basis: RawTrade["priceBasis"] = null;
      let source: string | null = null;
      for (const l of legs) {
        const q = quoteUsd(l.asset, l.amount, s.timestamp, price);
        if (!q) return { usd: null, basis: null, source: null };
        usd += q.usd;
        basis = basis ?? q.basis;
        source = source ?? q.source;
      }
      return { usd, basis, source };
    };

    if (soldT.length === 0 && boughtT.length === 1 && soldQ.length) {
      const v = valueQuotes(soldQ);
      const t = boughtT[0]!;
      trades.push({ hash: s.hash, timestamp: s.timestamp, side: "buy", token: t.asset, amount: t.amount, counterAsset: soldQ[0]!.asset, counterAmount: soldQ[0]!.amount, usdValue: v.usd, priceBasis: v.basis, priceSource: v.source });
    } else if (boughtT.length === 0 && soldT.length === 1 && boughtQ.length) {
      const v = valueQuotes(boughtQ);
      const t = soldT[0]!;
      trades.push({ hash: s.hash, timestamp: s.timestamp, side: "sell", token: t.asset, amount: t.amount, counterAsset: boughtQ[0]!.asset, counterAmount: boughtQ[0]!.amount, usdValue: v.usd, priceBasis: v.basis, priceSource: v.source, ...(s.proceedsTo ? { proceedsTo: s.proceedsTo } : {}) });
    } else if (soldT.length === 1 && boughtT.length === 1 && !soldQ.length && !boughtQ.length) {
      const a = soldT[0]!;
      const b = boughtT[0]!;
      const pa = price(a.asset.address, s.timestamp);
      const pb = price(b.asset.address, s.timestamp);
      const usd = pa ? pa.usd * a.amount : pb ? pb.usd * b.amount : null;
      const source = pa?.source ?? pb?.source ?? null;
      trades.push({ hash: s.hash, timestamp: s.timestamp, side: "sell", token: a.asset, amount: a.amount, counterAsset: b.asset, counterAmount: b.amount, usdValue: usd, priceBasis: usd === null ? null : pa ? "market-price" : "counter-leg", priceSource: source });
      trades.push({ hash: s.hash, timestamp: s.timestamp, side: "buy", token: b.asset, amount: b.amount, counterAsset: a.asset, counterAmount: a.amount, usdValue: usd, priceBasis: usd === null ? null : pb ? "market-price" : "counter-leg", priceSource: source });
    } else if (soldT.length === 0 && boughtT.length === 0) {
      // quote rotation (e.g. ETH → USDC): not a token trade
    } else skipped++;
  }
  return { trades, skipped };
}

interface Lot {
  qty: number;
  costPerUnit: number | null;
  ts: number;
  hash: string;
  positionId: string | null;
}

type LedgerEvent =
  | { kind: "trade"; ts: number; order: number; trade: RawTrade }
  | { kind: "xin" | "xout"; ts: number; order: number; hash: string; token: AssetRef; amount: number };

interface PosState extends Position {
  peakQty: number;
  costOfSold: number;
  costOfSoldKnown: boolean;
  costKnownQty: number;
  totalInQty: number;
  firstSellTs: number | null;
  lastSellTs: number | null;
  lastBuyBeforeSellTs: number | null;
  pnlKnown: boolean;
  proceedsKnown: boolean;
  costKnown: boolean;
  xoutClosedQty: number;
}

export interface LedgerResult {
  trades: Trade[];
  positions: Position[];
  unmatchedSells: number;
  skippedSwaps: number;
}

const DUST = 1e-6;

/**
 * Step 3: FIFO cost-basis ledger per token.
 * - BUY adds a lot with known cost (if the trade was priced).
 * - Plain transfers in add lots with unknown cost; they never open a position
 *   on their own (this keeps unsolicited airdrops out of trading metrics).
 * - SELL consumes lots oldest-first. Realised PnL is reported only when every
 *   consumed lot has a known cost and the sell was priced; otherwise null.
 * - A position closes when its remaining quantity falls below 0.0001% of its peak.
 */
export function runLedger(swaps: Swap[], txs: ClassifiedTx[], price: PriceLookup): LedgerResult {
  const { trades: raw, skipped } = swapsToTrades(swaps, price);
  const events: LedgerEvent[] = [];
  let order = 0;
  for (const t of raw) events.push({ kind: "trade", ts: t.timestamp, order: order++, trade: t });
  for (const t of txs) {
    // Deposits, withdrawals and bridges move holdings like transfers; they are not trades.
    if (!["transfer_in", "transfer_out", "mint", "deposit", "withdraw", "bridge_out"].includes(t.category)) continue;
    for (const d of t.deltas) {
      if (d.asset.kind !== "token") continue;
      events.push({ kind: d.amount > 0 ? "xin" : "xout", ts: t.timestamp, order: order++, hash: t.hash, token: d.asset, amount: Math.abs(d.amount) });
    }
  }
  events.sort((a, b) => a.ts - b.ts || a.order - b.order);

  const lots = new Map<string, Lot[]>();
  const open = new Map<string, PosState>();
  const positions: PosState[] = [];
  const trades: Trade[] = [];
  let unmatchedSells = 0;
  const counter = new Map<string, number>();

  const openPosition = (token: AssetRef, ts: number): PosState => {
    const n = (counter.get(token.address) ?? 0) + 1;
    counter.set(token.address, n);
    const p: PosState = {
      id: `${token.address}#${n}`,
      token,
      openedAt: ts,
      closedAt: null,
      status: "open",
      buys: 0,
      sells: 0,
      boughtAmount: 0,
      soldAmount: 0,
      transferredInAmount: 0,
      transferredOutAmount: 0,
      remainingAmount: 0,
      remainingCostUsd: null,
      costUsd: 0,
      proceedsUsd: 0,
      avgEntryPriceUsd: null,
      avgExitPriceUsd: null,
      realizedPnlUsd: 0,
      realizedRoi: null,
      unrealizedPnlUsd: null,
      currentPriceUsd: null,
      avgHoldingSeconds: null,
      accumulationSpanHours: 0,
      accumulated: false,
      exitStyle: "open",
      entryTxs: [],
      exitTxs: [],
      costCoverage: 1,
      peakQty: 0,
      costOfSold: 0,
      costOfSoldKnown: true,
      costKnownQty: 0,
      totalInQty: 0,
      firstSellTs: null,
      lastSellTs: null,
      lastBuyBeforeSellTs: null,
      pnlKnown: true,
      proceedsKnown: true,
      costKnown: true,
      xoutClosedQty: 0,
    };
    open.set(token.address, p);
    positions.push(p);
    return p;
  };

  const holdSamples = new Map<string, { v: number; w: number }[]>();

  const consume = (token: string, qty: number, ts: number) => {
    const list = lots.get(token) ?? [];
    let left = qty;
    let cost = 0;
    let costKnown = true;
    const holds: { v: number; w: number }[] = [];
    while (left > 0 && list.length) {
      const lot = list[0]!;
      const take = Math.min(lot.qty, left);
      if (lot.costPerUnit === null) costKnown = false;
      else cost += take * lot.costPerUnit;
      holds.push({ v: ts - lot.ts, w: take });
      lot.qty -= take;
      left -= take;
      if (lot.qty <= take * 1e-9 || lot.qty <= 0) list.shift();
    }
    lots.set(token, list);
    return { matched: qty - Math.max(0, left), unmatched: Math.max(0, left), cost, costKnown, holds };
  };

  const remaining = (token: string) => (lots.get(token) ?? []).reduce((a, l) => a + l.qty, 0);

  const maybeClose = (p: PosState, ts: number) => {
    const rem = remaining(p.token.address);
    p.remainingAmount = rem;
    if (rem <= p.peakQty * DUST || rem <= 0) {
      p.status = "closed";
      p.closedAt = ts;
      p.remainingAmount = 0;
      open.delete(p.token.address);
      const l = lots.get(p.token.address);
      if (l) l.length = 0;
    }
  };

  for (const e of events) {
    if (e.kind === "xin") {
      const p = open.get(e.token.address) ?? null;
      (lots.get(e.token.address) ?? lots.set(e.token.address, []).get(e.token.address)!).push({ qty: e.amount, costPerUnit: null, ts: e.ts, hash: e.hash, positionId: p?.id ?? null });
      if (p) {
        p.transferredInAmount += e.amount;
        p.totalInQty += e.amount;
        p.peakQty = Math.max(p.peakQty, remaining(e.token.address));
      }
      continue;
    }
    if (e.kind === "xout") {
      const p = open.get(e.token.address);
      consume(e.token.address, e.amount, e.ts);
      if (p) {
        p.transferredOutAmount += e.amount;
        p.exitTxs.push(e.hash);
        const before = p.remainingAmount;
        maybeClose(p, e.ts);
        if (p.status === "closed") p.xoutClosedQty += before;
      }
      continue;
    }

    if (e.kind !== "trade") continue;
    const t = e.trade;
    const addr = t.token.address;
    const priceUsd = t.usdValue !== null && t.amount > 0 ? t.usdValue / t.amount : null;

    if (t.side === "buy") {
      let p = open.get(addr);
      if (!p) {
        // Tokens already held by transfer before this buy join the new position.
        p = openPosition(t.token, t.timestamp);
        for (const l of lots.get(addr) ?? []) {
          if (l.positionId === null) {
            l.positionId = p.id;
            p.transferredInAmount += l.qty;
            p.totalInQty += l.qty;
            p.openedAt = Math.min(p.openedAt, l.ts);
          }
        }
      }
      (lots.get(addr) ?? lots.set(addr, []).get(addr)!).push({ qty: t.amount, costPerUnit: priceUsd, ts: t.timestamp, hash: t.hash, positionId: p.id });
      p.buys++;
      p.boughtAmount += t.amount;
      p.totalInQty += t.amount;
      if (priceUsd !== null) p.costKnownQty += t.amount;
      if (t.usdValue === null) p.costKnown = false;
      else p.costUsd! += t.usdValue;
      p.entryTxs.push(t.hash);
      if (p.firstSellTs === null) p.lastBuyBeforeSellTs = t.timestamp;
      p.peakQty = Math.max(p.peakQty, remaining(addr));
      trades.push({ ...t, id: `${t.hash}:${addr}:buy`, priceUsd, positionId: p.id, realizedPnlUsd: null, holdingSeconds: null, unmatchedAmount: 0 });
      continue;
    }

    // sell
    let p = open.get(addr);
    if (!p) {
      p = openPosition(t.token, t.timestamp);
      for (const l of lots.get(addr) ?? []) {
        if (l.positionId === null) {
          l.positionId = p.id;
          p.transferredInAmount += l.qty;
          p.totalInQty += l.qty;
          p.openedAt = Math.min(p.openedAt, l.ts);
        }
      }
      p.peakQty = Math.max(p.peakQty, remaining(addr));
    }
    const c = consume(addr, t.amount, t.timestamp);
    if (c.unmatched > t.amount * 0.01) unmatchedSells++;
    const matchedShare = t.amount > 0 ? c.matched / t.amount : 0;
    let pnl: number | null = null;
    if (t.usdValue !== null && c.costKnown && c.unmatched <= t.amount * 0.01 && c.matched > 0) pnl = t.usdValue * matchedShare - c.cost;
    const hold = weightedMean(c.holds);
    const hs = holdSamples.get(p.id) ?? [];
    hs.push(...c.holds);
    holdSamples.set(p.id, hs);
    p.sells++;
    p.soldAmount += t.amount;
    if (t.usdValue === null) p.proceedsKnown = false;
    else p.proceedsUsd! += t.usdValue;
    if (pnl === null) p.pnlKnown = false;
    else p.realizedPnlUsd! += pnl;
    if (c.costKnown && c.unmatched <= t.amount * 0.01) p.costOfSold += c.cost;
    else p.costOfSoldKnown = false;
    p.firstSellTs = p.firstSellTs ?? t.timestamp;
    p.lastSellTs = t.timestamp;
    p.exitTxs.push(t.hash);
    trades.push({ ...t, id: `${t.hash}:${addr}:sell`, priceUsd, positionId: p.id, realizedPnlUsd: pnl, holdingSeconds: hold, unmatchedAmount: c.unmatched });
    maybeClose(p, t.timestamp);
  }

  // Finalise derived position fields.
  const out: Position[] = positions.map((p) => {
    const buyTimes = trades.filter((t) => t.positionId === p.id && t.side === "buy" && (p.firstSellTs === null || t.timestamp <= p.firstSellTs)).map((t) => t.timestamp);
    const span = buyTimes.length > 1 ? (Math.max(...buyTimes) - Math.min(...buyTimes)) / HOUR : 0;
    let exitStyle: ExitStyle = "open";
    if (p.status === "closed") {
      if (p.sells === 0 || p.xoutClosedQty > 0) exitStyle = "transfer";
      else if (p.sells >= 2 && p.firstSellTs !== null && p.lastSellTs !== null && p.lastSellTs - p.firstSellTs >= 6 * HOUR) exitStyle = "gradual";
      else exitStyle = "single";
    } else if (p.sells > 0) exitStyle = "partial";
    const hold = weightedMean(holdSamples.get(p.id) ?? []);
    const costUsd = p.costKnown && p.buys > 0 ? p.costUsd : p.buys === 0 ? null : null;
    const proceeds = p.proceedsKnown && p.sells > 0 ? p.proceedsUsd : null;
    const realized = p.sells > 0 && p.pnlKnown ? p.realizedPnlUsd : null;
    const {
      peakQty: _a, costOfSold, costOfSoldKnown, costKnownQty, totalInQty, firstSellTs: _b, lastSellTs: _c, lastBuyBeforeSellTs: _d, pnlKnown: _e, proceedsKnown: _f, costKnown: _g, xoutClosedQty: _h,
      ...base
    } = p;
    const remLots = p.status === "open" ? (lots.get(p.token.address) ?? []) : [];
    const remainingCostUsd = remLots.length && remLots.every((l) => l.costPerUnit !== null) ? remLots.reduce((a, l) => a + l.qty * l.costPerUnit!, 0) : null;
    return {
      ...base,
      remainingAmount: p.status === "open" ? remaining(p.token.address) : 0,
      remainingCostUsd,
      costUsd,
      proceedsUsd: proceeds,
      avgEntryPriceUsd: costUsd !== null && p.boughtAmount > 0 ? costUsd / p.boughtAmount : null,
      avgExitPriceUsd: proceeds !== null && p.soldAmount > 0 ? proceeds / p.soldAmount : null,
      realizedPnlUsd: realized,
      realizedRoi: realized !== null && costOfSoldKnown && costOfSold > 0 ? realized / costOfSold : null,
      avgHoldingSeconds: hold,
      accumulationSpanHours: span,
      accumulated: buyTimes.length >= 3 && span >= 24,
      exitStyle,
      costCoverage: totalInQty > 0 ? costKnownQty / totalInQty : 0,
    };
  });

  return { trades, positions: out, unmatchedSells, skippedSwaps: skipped };
}

/** Attach current prices to open positions (estimated unrealised PnL = value of remaining lots − their FIFO cost). */
export function markOpenPositions(positions: Position[], current: Map<string, PricePoint>) {
  for (const p of positions) {
    if (p.status !== "open" || p.remainingAmount <= 0) continue;
    const cp = current.get(p.token.address);
    p.currentPriceUsd = cp?.usd ?? null;
    p.unrealizedPnlUsd = cp && p.remainingCostUsd !== null ? p.remainingAmount * cp.usd - p.remainingCostUsd : null;
  }
}
