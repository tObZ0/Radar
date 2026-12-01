/**
 * @darkpool/matching: deterministic frequent-batch-auction engine.
 *
 * Pure functions and bigint arithmetic only. The same input set always yields the same output,
 * regardless of input order. Every fill produced is checked with `checkFill` and `checkUniformPrice`,
 * which mirror DarkPoolSettlement's on-chain checks exactly. An order that would fail on-chain is
 * excluded (with a reason) and the auction re-runs without it.
 *
 * Price convention: priceX18 = quote atoms per 1e18 base atoms (same as the contract).
 */

export const PRICE_ONE = 10n ** 18n;
const BPS = 10_000n;
const MAX_U256 = (1n << 256n) - 1n;

export interface EngineOrder {
  /** Matcher-internal handle (random, from the client). Used only for tie-breaking and reporting. */
  handle: string;
  orderHash: `0x${string}`;
  maker: string;
  sellToken: string;
  buyToken: string;
  sellAmount: bigint;
  minBuyAmount: bigint;
  maxBuyAmount: bigint; // 0 = unlimited cap on cumulative gross buy-token received
  minFillSell: bigint;
  maxFillPerBatch: bigint; // 0 = unlimited
  minFillInterval: number; // seconds
  validAfter: bigint; // unix seconds
  expiry: bigint; // unix seconds
  counterparty: string; // must be zero address for batch matching
  /** On-chain state for this order. */
  sold: bigint;
  bought: bigint;
  lastFillAt: number;
  /** Matcher receipt time (ms). Earlier = higher priority at equal price. */
  receivedAt: number;
  /** Spendable vault balance reserved for this order (solvency cap), in sellToken atoms. */
  available: bigint;
}

export interface Market {
  base: string;
  quote: string;
}

export interface BatchParams {
  now: number; // unix seconds; must be <= the block timestamp at settlement
  feeBps: number;
  /** Optional reference mid (e.g. HyperCore). When set, the clearing price is clamp(ref, pLow, pHigh). */
  referencePriceX18?: bigint;
}

export interface EngineFill {
  handle: string;
  orderHash: `0x${string}`;
  maker: string;
  sellsBase: boolean;
  sellFilled: bigint;
  buyFilled: bigint;
}

export interface Exclusion {
  handle: string;
  reason: string;
}

export interface BatchResult {
  priceX18: bigint | null;
  fills: EngineFill[];
  baseVolume: bigint;
  excluded: Exclusion[];
}

const ZERO = "0x0000000000000000000000000000000000000000";
const eqAddr = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// ───────────────────────── contract-equivalent checks ─────────────────────────

export type FillCheck = { ok: true; fee: bigint } | { ok: false; reason: string };

/** Mirror of DarkPoolSettlement._validateAndRecord (minus signature, cancel and epoch, which are checked elsewhere). */
export function checkFill(
  o: Pick<
    EngineOrder,
    | "sellAmount" | "minBuyAmount" | "maxBuyAmount" | "minFillSell" | "maxFillPerBatch" | "minFillInterval" | "validAfter" | "expiry"
    | "sold" | "bought" | "lastFillAt"
  >,
  sellFilled: bigint,
  buyFilled: bigint,
  now: number,
  feeBps: number,
): FillCheck {
  const t = BigInt(now);
  if (t < o.validAfter) return { ok: false, reason: "not yet valid" };
  if (t > o.expiry) return { ok: false, reason: "expired" };
  if (sellFilled <= 0n || buyFilled <= 0n) return { ok: false, reason: "zero fill" };
  const rem = o.sellAmount - o.sold;
  if (sellFilled > rem) return { ok: false, reason: "overfill" };
  const boughtAfter = o.bought + buyFilled;
  if (o.maxBuyAmount !== 0n && boughtAfter > o.maxBuyAmount) return { ok: false, reason: "overfill (buy cap)" };
  const completes = sellFilled === rem || (o.maxBuyAmount !== 0n && boughtAfter === o.maxBuyAmount);
  if (sellFilled < o.minFillSell && !completes) return { ok: false, reason: "below min fill" };
  if (o.maxFillPerBatch !== 0n && sellFilled > o.maxFillPerBatch) return { ok: false, reason: "above batch cap" };
  if (o.lastFillAt !== 0 && now < o.lastFillAt + o.minFillInterval) return { ok: false, reason: "fill interval" };
  const fee = (buyFilled * BigInt(feeBps)) / BPS;
  if ((buyFilled - fee) * o.sellAmount < o.minBuyAmount * sellFilled) return { ok: false, reason: "limit price" };
  return { ok: true, fee };
}

/** Mirror of the contract's uniform-price check: quote == floor(base*p/1e18) or +1. */
export function checkUniformPrice(baseAmt: bigint, quoteAmt: bigint, priceX18: bigint): boolean {
  const expected = (baseAmt * priceX18) / PRICE_ONE;
  return quoteAmt === expected || quoteAmt === expected + 1n;
}

// ───────────────────────── helpers ─────────────────────────

const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;
const minB = (a: bigint, b: bigint) => (a < b ? a : b);

interface Side {
  o: EngineOrder;
  limit: bigint; // ask: min price; bid: max price (X18)
  qty: bigint; // ask: base atoms available; bid: quote atoms available
  buyCap: bigint | null; // remaining maxBuyAmount (ask: quote atoms; bid: base atoms), null = unlimited
}

function remainingCap(o: EngineOrder): bigint {
  let r = o.sellAmount - o.sold;
  if (o.maxFillPerBatch !== 0n) r = minB(r, o.maxFillPerBatch);
  return minB(r, o.available);
}

/** Effective limits including the protocol fee (net-of-fee semantics, as on-chain). */
function askLimit(o: EngineOrder, feeBps: bigint): bigint {
  if (o.minBuyAmount === 0n) return 0n;
  return ceilDiv(o.minBuyAmount * PRICE_ONE * BPS, o.sellAmount * (BPS - feeBps));
}

function bidLimit(o: EngineOrder, feeBps: bigint): bigint {
  if (o.minBuyAmount === 0n) return MAX_U256;
  return (o.sellAmount * PRICE_ONE * (BPS - feeBps)) / (o.minBuyAmount * BPS);
}

function compareStr(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** asks: lower limit first; bids: higher limit first; then earlier receipt; then handle. */
function prioritySort(sides: Side[], isAsk: boolean) {
  sides.sort((x, y) => {
    if (x.limit !== y.limit) return (isAsk ? x.limit < y.limit : x.limit > y.limit) ? -1 : 1;
    if (x.o.receivedAt !== y.o.receivedAt) return x.o.receivedAt - y.o.receivedAt;
    return compareStr(x.o.handle, y.o.handle);
  });
}

function bidBaseAt(qQuote: bigint, p: bigint) {
  return (qQuote * PRICE_ONE) / p;
}

/** Base atoms this side can trade at price p, honouring both the sell budget and the buy cap. */
function baseCap(s: Side, isAsk: boolean, p: bigint): bigint {
  if (isAsk) {
    if (s.buyCap === null) return s.qty;
    // quote received = floor(b*p/1e18) (+1 slack) must stay <= cap → b <= (cap-1)*1e18/p, conservatively
    const capBase = s.buyCap > 0n ? ((s.buyCap - 1n) * PRICE_ONE) / p : 0n;
    return minB(s.qty, capBase);
  }
  const b = bidBaseAt(s.qty, p);
  return s.buyCap === null ? b : minB(b, s.buyCap);
}

function volumeAt(asks: Side[], bids: Side[], p: bigint): bigint {
  let s = 0n;
  for (const a of asks) if (a.limit <= p) s += baseCap(a, true, p);
  let d = 0n;
  for (const b of bids) if (b.limit >= p) d += baseCap(b, false, p);
  return minB(s, d);
}

/**
 * Allocate `total` base across `sides` in priority order. Orders at the same limit share pro-rata
 * by capacity; the integer remainder goes by priority (time, then handle).
 */
function allocate(sides: Side[], caps: bigint[], total: bigint): bigint[] {
  const out = sides.map(() => 0n);
  let left = total;
  let i = 0;
  while (i < sides.length && left > 0n) {
    let j = i;
    while (j < sides.length && sides[j]!.limit === sides[i]!.limit) j++;
    let levelCap = 0n;
    for (let k = i; k < j; k++) levelCap += caps[k]!;
    if (levelCap <= left) {
      for (let k = i; k < j; k++) out[k] = caps[k]!;
      left -= levelCap;
    } else {
      let given = 0n;
      for (let k = i; k < j; k++) {
        const share = (caps[k]! * left) / levelCap;
        out[k] = share;
        given += share;
      }
      let rem = left - given;
      for (let k = i; k < j && rem > 0n; k++) {
        if (out[k]! < caps[k]!) {
          out[k] = out[k]! + 1n;
          rem--;
        }
      }
      left = 0n;
    }
    i = j;
  }
  return out;
}

function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return a;
}

/**
 * Snap `target` to the coarsest power-of-ten tick that (a) lies inside [lo, hi] and (b) moves the price by at most
 * 1 basis point. Coarser ticks mean coarser exact-fill granularity (g = 1e18 / gcd(p, 1e18)); the 1 bp bound keeps
 * the clearing price faithful to the reference / midpoint.
 */
export function snapToTick(target: bigint, lo: bigint, hi: bigint): bigint {
  const tol = target / 10_000n;
  for (let k = 18n; k >= 0n; k--) {
    const t = 10n ** k;
    const first = ((lo + t - 1n) / t) * t;
    const last = (hi / t) * t;
    if (first > last) continue;
    let m = ((target + t / 2n) / t) * t;
    if (m < first) m = first;
    if (m > last) m = last;
    const dev = m > target ? m - target : target - m;
    if (dev <= tol) return m;
  }
  return target;
}

// ───────────────────────── the auction ─────────────────────────

export function runBatch(market: Market, input: EngineOrder[], params: BatchParams): BatchResult {
  const fee = BigInt(params.feeBps);
  const excluded: Exclusion[] = [];
  const excludedSet = new Set<string>();
  const exclude = (o: EngineOrder, reason: string) => {
    if (!excludedSet.has(o.handle)) {
      excludedSet.add(o.handle);
      excluded.push({ handle: o.handle, reason });
    }
  };

  // Canonical order: input order must not influence the result.
  const orders = [...input].sort((a, b) => compareStr(a.handle, b.handle));
  const seen = new Set<string>();
  for (const o of orders) {
    if (seen.has(o.orderHash)) exclude(o, "duplicate order");
    seen.add(o.orderHash);
  }

  // Static eligibility.
  const now = BigInt(params.now);
  for (const o of orders) {
    if (excludedSet.has(o.handle)) continue;
    const sellsBase = eqAddr(o.sellToken, market.base) && eqAddr(o.buyToken, market.quote);
    const buysBase = eqAddr(o.sellToken, market.quote) && eqAddr(o.buyToken, market.base);
    if (!sellsBase && !buysBase) exclude(o, "wrong market");
    else if (!eqAddr(o.counterparty, ZERO)) exclude(o, "OTC-only order");
    else if (now < o.validAfter) exclude(o, "not yet valid");
    else if (now > o.expiry) exclude(o, "expired");
    else if (o.sold >= o.sellAmount || (o.maxBuyAmount !== 0n && o.bought >= o.maxBuyAmount)) exclude(o, "filled");
    else if (o.lastFillAt !== 0 && params.now < o.lastFillAt + o.minFillInterval) exclude(o, "fill interval");
    else if (remainingCap(o) <= 0n) exclude(o, "insufficient balance");
  }

  // Self-trade prevention: if a maker is on both sides, drop the side whose first order arrived later.
  const byMaker = new Map<string, { ask: EngineOrder[]; bid: EngineOrder[] }>();
  for (const o of orders) {
    if (excludedSet.has(o.handle)) continue;
    const k = o.maker.toLowerCase();
    const e = byMaker.get(k) ?? { ask: [], bid: [] };
    (eqAddr(o.sellToken, market.base) ? e.ask : e.bid).push(o);
    byMaker.set(k, e);
  }
  // At one uniform price p, a maker's ask (limit <= p) and bid (limit >= p) can both fill only if they cross
  // each other. Non-crossing two-sided quotes (hidden liquidity) are therefore kept; crossing ones lose the later side.
  for (const { ask, bid } of byMaker.values()) {
    if (ask.length && bid.length) {
      const minAsk = ask.reduce((m, o) => (askLimit(o, fee) < m ? askLimit(o, fee) : m), MAX_U256);
      const maxBid = bid.reduce((m, o) => (bidLimit(o, fee) > m ? bidLimit(o, fee) : m), 0n);
      if (maxBid < minAsk) continue;
      const firstAsk = Math.min(...ask.map((o) => o.receivedAt));
      const firstBid = Math.min(...bid.map((o) => o.receivedAt));
      for (const o of firstAsk <= firstBid ? bid : ask) exclude(o, "self-trade prevention");
    }
  }

  // Iterate: run the auction; drop any order whose fill would fail on-chain; repeat.
  for (let iter = 0; iter <= orders.length; iter++) {
    const live = orders.filter((o) => !excludedSet.has(o.handle));
    const asks: Side[] = [];
    const bids: Side[] = [];
    for (const o of live) {
      const buyCap = o.maxBuyAmount === 0n ? null : o.maxBuyAmount - o.bought;
      if (eqAddr(o.sellToken, market.base)) asks.push({ o, limit: askLimit(o, fee), qty: remainingCap(o), buyCap });
      else bids.push({ o, limit: bidLimit(o, fee), qty: remainingCap(o), buyCap });
    }
    if (!asks.length || !bids.length) return { priceX18: null, fills: [], baseVolume: 0n, excluded };
    prioritySort(asks, true);
    prioritySort(bids, false);

    // Candidate clearing prices: all finite limits.
    const cands = [...new Set([...asks, ...bids].map((s) => s.limit).filter((p) => p > 0n && p < MAX_U256))].sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    let best = 0n;
    let pLow = 0n;
    let pHigh = 0n;
    for (const p of cands) {
      const v = volumeAt(asks, bids, p);
      if (v > best) {
        best = v;
        pLow = p;
        pHigh = p;
      } else if (v === best && v > 0n) {
        pHigh = p;
      }
    }
    if (best === 0n) return { priceX18: null, fills: [], baseVolume: 0n, excluded };

    const target = params.referencePriceX18 !== undefined
      ? (params.referencePriceX18 < pLow ? pLow : params.referencePriceX18 > pHigh ? pHigh : params.referencePriceX18)
      : (pLow + pHigh) / 2n;
    // Snap to the coarsest decimal tick inside [pLow, pHigh]. With price = k * 10^t, fills in multiples of
    // g = 1e18 / gcd(price, 1e18) base atoms convert to quote EXACTLY, so both sides balance with no rounding.
    let price = snapToTick(target, pLow, pHigh);
    if (volumeAt(asks, bids, price) === 0n) price = pLow;
    const g = PRICE_ONE / gcd(price, PRICE_ONE);

    const A = asks.filter((a) => a.limit <= price);
    const B = bids.filter((b) => b.limit >= price);
    const aCaps = A.map((a) => baseCap(a, true, price) / g);
    const bCaps = B.map((b) => baseCap(b, false, price) / g);
    const sumA = aCaps.reduce((x, y) => x + y, 0n);
    const sumB = bCaps.reduce((x, y) => x + y, 0n);
    const Q = minB(sumA, sumB);
    if (Q === 0n) return { priceX18: null, fills: [], baseVolume: 0n, excluded };
    const aAlloc = allocate(A, aCaps, Q).map((u) => u * g);
    const bAlloc = allocate(B, bCaps, Q).map((u) => u * g);

    type Draft = { s: Side; sellsBase: boolean; base: bigint; quote: bigint };
    const drafts: Draft[] = [];
    A.forEach((s, i) => aAlloc[i]! > 0n && drafts.push({ s, sellsBase: true, base: aAlloc[i]!, quote: (aAlloc[i]! * price) / PRICE_ONE }));
    B.forEach((s, i) => bAlloc[i]! > 0n && drafts.push({ s, sellsBase: false, base: bAlloc[i]!, quote: (bAlloc[i]! * price) / PRICE_ONE }));
    const quoteIn = drafts.filter((d) => !d.sellsBase).reduce((x, d) => x + d.quote, 0n);
    const quoteOut = drafts.filter((d) => d.sellsBase).reduce((x, d) => x + d.quote, 0n);
    if (quoteIn !== quoteOut) throw new Error("invariant: exact-tick allocation must balance"); // unreachable by construction

    // Validate every fill exactly as the contract will.
    let failed = false;
    const fills: EngineFill[] = [];
    for (const d of drafts) {
      const sellFilled = d.sellsBase ? d.base : d.quote;
      const buyFilled = d.sellsBase ? d.quote : d.base;
      const c = checkFill(d.s.o, sellFilled, buyFilled, params.now, params.feeBps);
      if (!c.ok || !checkUniformPrice(d.base, d.quote, price) || sellFilled > d.s.o.available) {
        exclude(d.s.o, c.ok ? "uniform price / balance" : c.reason);
        failed = true;
        continue;
      }
      fills.push({ handle: d.s.o.handle, orderHash: d.s.o.orderHash, maker: d.s.o.maker, sellsBase: d.sellsBase, sellFilled, buyFilled });
    }
    if (failed) continue;

    // Deterministic output order.
    fills.sort((x, y) => compareStr(x.handle, y.handle));
    const baseVolume = fills.filter((f) => f.sellsBase).reduce((x, f) => x + f.sellFilled, 0n);
    return { priceX18: price, fills, baseVolume, excluded };
  }
  return { priceX18: null, fills: [], baseVolume: 0n, excluded };
}
