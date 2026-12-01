import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { checkFill, checkUniformPrice, runBatch, PRICE_ONE, type EngineOrder, type Market } from "../src/index";

const BASE = "0x00000000000000000000000000000000000000b1";
const QUOTE = "0x00000000000000000000000000000000000000c2";
const ZERO = "0x0000000000000000000000000000000000000000";
const market: Market = { base: BASE, quote: QUOTE };
const NOW = 1_800_000_000;
const E18 = 10n ** 18n;
const E6 = 10n ** 6n;

let n = 0;
function order(p: Partial<EngineOrder> & { side: "ask" | "bid"; sellAmount: bigint; minBuyAmount: bigint; maker?: string }): EngineOrder {
  n++;
  const { side, ...rest } = p;
  return {
    handle: `h${String(n).padStart(4, "0")}`,
    orderHash: `0x${n.toString(16).padStart(64, "0")}`,
    maker: p.maker ?? `0x${(1000 + n).toString(16).padStart(40, "0")}`,
    sellToken: side === "ask" ? BASE : QUOTE,
    buyToken: side === "ask" ? QUOTE : BASE,
    maxBuyAmount: 0n,
    minFillSell: 0n,
    maxFillPerBatch: 0n,
    minFillInterval: 0,
    validAfter: 0n,
    expiry: BigInt(NOW + 3600),
    counterparty: ZERO,
    sold: 0n,
    bought: 0n,
    lastFillAt: 0,
    receivedAt: n,
    available: p.sellAmount,
    ...rest,
  };
}

/** Independent verification of a batch result against the on-chain rules. */
function verify(orders: EngineOrder[], r: ReturnType<typeof runBatch>, feeBps = 0) {
  if (r.fills.length === 0) return;
  const p = r.priceX18!;
  const byHandle = new Map(orders.map((o) => [o.handle, o]));
  const seen = new Set<string>();
  let baseIn = 0n, baseOut = 0n, quoteIn = 0n, quoteOut = 0n;
  const makersAsk = new Set<string>(), makersBid = new Set<string>();
  for (const f of r.fills) {
    const o = byHandle.get(f.handle)!;
    expect(seen.has(f.handle)).toBe(false);
    seen.add(f.handle);
    const c = checkFill(o, f.sellFilled, f.buyFilled, NOW, feeBps);
    expect(c.ok, `fill ${f.handle} ${c.ok ? "" : c.reason}`).toBe(true);
    expect(f.sellFilled <= o.available).toBe(true);
    const base = f.sellsBase ? f.sellFilled : f.buyFilled;
    const quote = f.sellsBase ? f.buyFilled : f.sellFilled;
    expect(checkUniformPrice(base, quote, p)).toBe(true);
    if (f.sellsBase) { baseIn += base; quoteOut += quote; makersAsk.add(o.maker); }
    else { baseOut += base; quoteIn += quote; makersBid.add(o.maker); }
  }
  expect(baseIn).toBe(baseOut);
  expect(quoteIn).toBe(quoteOut);
  for (const m of makersAsk) expect(makersBid.has(m)).toBe(false);
}

describe("batch auction: examples", () => {
  it("crossing orders clear at the midpoint without a reference", () => {
    const a = order({ side: "ask", sellAmount: 10n * E18, minBuyAmount: 390n * E6 }); // 39
    const b = order({ side: "bid", sellAmount: 410n * E6, minBuyAmount: 10n * E18 }); // 41
    const r = runBatch(market, [a, b], { now: NOW, feeBps: 0 });
    expect(r.priceX18).toBe(40n * E6);
    expect(r.baseVolume).toBe(10n * E18);
    verify([a, b], r);
  });

  it("uses the reference mid when it lies inside the clearing interval, clamps otherwise", () => {
    const a = order({ side: "ask", sellAmount: 10n * E18, minBuyAmount: 390n * E6 });
    const b = order({ side: "bid", sellAmount: 410n * E6, minBuyAmount: 10n * E18 });
    expect(runBatch(market, [a, b], { now: NOW, feeBps: 0, referencePriceX18: 405n * E6 / 10n }).priceX18).toBe(405n * E6 / 10n);
    expect(runBatch(market, [a, b], { now: NOW, feeBps: 0, referencePriceX18: 50n * E6 }).priceX18).toBe(41n * E6);
  });

  it("non-crossing book produces no trade", () => {
    const a = order({ side: "ask", sellAmount: 10n * E18, minBuyAmount: 450n * E6 });
    const b = order({ side: "bid", sellAmount: 400n * E6, minBuyAmount: 10n * E18 });
    const r = runBatch(market, [a, b], { now: NOW, feeBps: 0 });
    expect(r.fills).toHaveLength(0);
    expect(r.priceX18).toBeNull();
  });

  it("price priority, then time priority on the long side", () => {
    const a1 = order({ side: "ask", sellAmount: 5n * E18, minBuyAmount: 190n * E6 }); // 38
    const a2 = order({ side: "ask", sellAmount: 5n * E18, minBuyAmount: 175n * E6 }); // 35 (better)
    const a3 = order({ side: "ask", sellAmount: 5n * E18, minBuyAmount: 190n * E6 }); // 38, later
    const b = order({ side: "bid", sellAmount: 400n * E6, minBuyAmount: 1n }); // market-ish buy
    const r = runBatch(market, [a1, a2, a3, b], { now: NOW, feeBps: 0, referencePriceX18: 38n * E6 });
    verify([a1, a2, a3, b], r);
    const got = (h: string) => r.fills.find((f) => f.handle === h)?.sellFilled ?? 0n;
    expect(got(a2.handle)).toBe(5n * E18);
    expect(got(a1.handle) + got(a3.handle)).toBe(r.baseVolume - 5n * E18);
  });

  it("self-trade prevention keeps the earlier side", () => {
    const m = "0x00000000000000000000000000000000000000ee";
    const a = order({ side: "ask", sellAmount: 10n * E18, minBuyAmount: 390n * E6, maker: m });
    const b = order({ side: "bid", sellAmount: 410n * E6, minBuyAmount: 10n * E18, maker: m });
    const r = runBatch(market, [a, b], { now: NOW, feeBps: 0 });
    expect(r.fills).toHaveLength(0);
    expect(r.excluded).toContainEqual({ handle: b.handle, reason: "self-trade prevention" });
  });

  it("keeps a maker's non-crossing two-sided quotes (hidden liquidity) and fills one side", () => {
    const lp = "0x00000000000000000000000000000000000000aa";
    const lpAsk = order({ side: "ask", sellAmount: 50n * E18, minBuyAmount: 2050n * E6, maker: lp }); // 41
    const lpBid = order({ side: "bid", sellAmount: 1950n * E6, minBuyAmount: 50n * E18, maker: lp }); // 39
    const taker = order({ side: "bid", sellAmount: 420n * E6, minBuyAmount: 10n * E18 }); // 42
    const r = runBatch(market, [lpAsk, lpBid, taker], { now: NOW, feeBps: 0 });
    verify([lpAsk, lpBid, taker], r);
    expect(r.excluded.some((e) => e.reason === "self-trade prevention")).toBe(false);
    expect(r.fills.map((f) => f.handle).sort()).toEqual([lpAsk.handle, taker.handle].sort());
  });

  it("respects minFillSell, maxFillPerBatch, expiry, interval and balance", () => {
    const a = order({ side: "ask", sellAmount: 100n * E18, minBuyAmount: 3900n * E6, maxFillPerBatch: 10n * E18 });
    const tooBig = order({ side: "bid", sellAmount: 100n * E6, minBuyAmount: 2n * E18, minFillSell: 1000n * E6 });
    const expired = order({ side: "bid", sellAmount: 400n * E6, minBuyAmount: 1n, expiry: BigInt(NOW - 1) });
    const poor = order({ side: "bid", sellAmount: 400n * E6, minBuyAmount: 1n, available: 0n });
    const ok = order({ side: "bid", sellAmount: 800n * E6, minBuyAmount: 10n * E18 });
    const r = runBatch(market, [a, tooBig, expired, poor, ok], { now: NOW, feeBps: 0 });
    verify([a, tooBig, expired, poor, ok], r);
    expect(r.fills.find((f) => f.handle === a.handle)!.sellFilled).toBe(10n * E18);
    expect(r.excluded.map((e) => e.handle)).toEqual(expect.arrayContaining([expired.handle, poor.handle]));
    expect(r.fills.some((f) => f.handle === tooBig.handle)).toBe(false);
  });

  it("buy-exactly-N orders never receive more than N, even with budget left", () => {
    const a = order({ side: "ask", sellAmount: 100n * E18, minBuyAmount: 3900n * E6 }); // 39
    const b = order({ side: "bid", sellAmount: 410n * E6, minBuyAmount: 10n * E18, maxBuyAmount: 10n * E18 }); // buy 10 @ <=41
    const r = runBatch(market, [a, b], { now: NOW, feeBps: 0 });
    verify([a, b], r);
    expect(r.fills.find((f) => f.handle === b.handle)!.buyFilled).toBe(10n * E18);
    const done = runBatch(market, [a, { ...b, sold: 400n * E6, bought: 10n * E18 }], { now: NOW, feeBps: 0 });
    expect(done.fills).toHaveLength(0);
  });

  it("accounts for the fee in limits (net-of-fee semantics)", () => {
    const a = order({ side: "ask", sellAmount: 10n * E18, minBuyAmount: 400n * E6 }); // needs net 40
    const b = order({ side: "bid", sellAmount: 400n * E6, minBuyAmount: 10n * E18 }); // pays at most 40
    expect(runBatch(market, [a, b], { now: NOW, feeBps: 0 }).fills).toHaveLength(2);
    expect(runBatch(market, [a, b], { now: NOW, feeBps: 10 }).fills).toHaveLength(0);
  });
});

// ───────────────────────── property tests ─────────────────────────

const arbOrder = fc.record({
  side: fc.constantFrom<"ask" | "bid">("ask", "bid"),
  maker: fc.integer({ min: 1, max: 6 }),
  baseUnits: fc.bigInt({ min: 1n, max: 500n }),
  priceCents: fc.bigInt({ min: 3000n, max: 5000n }), // 30.00 .. 50.00
  minFillPct: fc.integer({ min: 0, max: 60 }),
  capPct: fc.integer({ min: 0, max: 100 }),
  availPct: fc.integer({ min: 0, max: 120 }),
  dust: fc.bigInt({ min: 0n, max: 999_999n }),
});

type Spec = typeof arbOrder extends fc.Arbitrary<infer T> ? T : never;
function build(specs: Spec[]): EngineOrder[] {
  return specs.map((s) => {
    const base = s.baseUnits * E18 / 10n + s.dust;
    const quote = (base * s.priceCents * E6) / (100n * E18) + 1n;
    const sellAmount = s.side === "ask" ? base : quote;
    const minBuyAmount = s.side === "ask" ? quote : base;
    return order({
      side: s.side,
      maxBuyAmount: s.side === "bid" && s.dust % 2n === 0n ? minBuyAmount : 0n,
      maker: `0x${s.maker.toString(16).padStart(40, "0")}`,
      sellAmount,
      minBuyAmount,
      minFillSell: (sellAmount * BigInt(s.minFillPct)) / 100n,
      maxFillPerBatch: s.capPct === 100 ? 0n : (sellAmount * BigInt(s.capPct + 1)) / 100n,
      available: (sellAmount * BigInt(s.availPct)) / 100n,
    });
  });
}

describe("batch auction: properties", () => {
  it("every fill passes the on-chain checks; tokens are conserved; no self-trades; no double fills", () => {
    fc.assert(
      fc.property(fc.array(arbOrder, { minLength: 2, maxLength: 14 }), fc.integer({ min: 0, max: 30 }), fc.option(fc.bigInt({ min: 30n, max: 50n })), (specs, feeBps, ref) => {
        const orders = build(specs);
        const r = runBatch(market, orders, { now: NOW, feeBps, referencePriceX18: ref === null ? undefined : ref * E6 });
        verify(orders, r, feeBps);
      }),
      { numRuns: 600 },
    );
  });

  it("is deterministic and independent of input order", () => {
    fc.assert(
      fc.property(fc.array(arbOrder, { minLength: 2, maxLength: 12 }), fc.integer({ min: 0, max: 1000 }), (specs, seed) => {
        const orders = build(specs);
        const shuffled = [...orders].sort((x, y) => ((x.handle.charCodeAt(4) * seed) % 7) - ((y.handle.charCodeAt(4) * seed) % 7));
        const a = runBatch(market, orders, { now: NOW, feeBps: 5 });
        const b = runBatch(market, shuffled, { now: NOW, feeBps: 5 });
        expect(b).toEqual(a);
      }),
      { numRuns: 300 },
    );
  });

  it("matches whenever the best bid crosses the best ask with real size (liveness)", () => {
    const a = order({ side: "ask", sellAmount: 3n * E18, minBuyAmount: 100n * E6 });
    const b = order({ side: "bid", sellAmount: 200n * E6, minBuyAmount: 2n * E18 });
    const r = runBatch(market, [a, b], { now: NOW, feeBps: 0 });
    expect(r.baseVolume > 0n).toBe(true);
    verify([a, b], r);
  });
});

it("PRICE_ONE matches the contract's 1e18 scale", () => expect(PRICE_ONE).toBe(E18));
