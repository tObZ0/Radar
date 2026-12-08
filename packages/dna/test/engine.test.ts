import { describe, expect, it } from "vitest";
import {
  buildProfile,
  classifyHistory,
  computeMetrics,
  diffProfiles,
  DEFAULT_THRESHOLDS,
  priceKey,
  runLedger,
  shrink,
  snapshotOf,
  toUnits,
  type Coverage,
  type HistTokenTransfer,
  type HistTx,
  type NetworkContext,
  type PricePoint,
  type PriceRequest,
  type PriceSource,
  type WalletHistory,
} from "../src/index";

const W = "0x1111111111111111111111111111111111111111";
const ROUTER = "0x2222222222222222222222222222222222222222";
const POOL = "0x3333333333333333333333333333333333333333";
const FRIEND = "0x4444444444444444444444444444444444444444";
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const TKN = "0x5555555555555555555555555555555555555555";
const SPAM = "0x6666666666666666666666666666666666666666";
const DAY = 86_400;
const T0 = 1_700_000_000;

const NET: NetworkContext = { chainId: 1, slug: "ethereum", name: "Ethereum", nativeSymbol: "ETH", wrappedNative: WETH, stablecoins: [{ address: USDC, symbol: "USDC", decimals: 6 }], explorerUrl: "https://etherscan.io" };
const cov = (complete = true): Coverage => ({ complete, providers: ["test"], fetchedAt: T0 + 100 * DAY, oldestTimestamp: T0, newestTimestamp: T0 + 90 * DAY, truncated: { txs: !complete, tokenTransfers: false, internal: false }, counts: { txs: 0, tokenTransfers: 0, internal: 0 }, notes: [] });

let n = 0;
const h = () => "0x" + (++n).toString(16).padStart(64, "0");
const wei = (eth: number) => (BigInt(Math.round(eth * 1e6)) * 10n ** 12n).toString();
const tok = (amt: number, d = 18) => (BigInt(Math.round(amt * 1e6)) * 10n ** BigInt(d - 6)).toString();

class Builder {
  txs: HistTx[] = [];
  tts: HistTokenTransfer[] = [];
  internal: WalletHistory["internalTransfers"] = [];
  /** buy TKN with USDC */
  buyUsdc(ts: number, usd: number, amount: number, token = TKN, sym = "TKN") {
    const hash = h();
    this.txs.push({ hash, blockNumber: ts, timestamp: ts, from: W, to: ROUTER, value: "0", status: "success", fee: wei(0.001) });
    this.tts.push({ hash, blockNumber: ts, timestamp: ts, token: USDC, symbol: "USDC", decimals: 6, from: W, to: POOL, value: tok(usd, 6) });
    this.tts.push({ hash, blockNumber: ts, timestamp: ts, token, symbol: sym, decimals: 18, from: POOL, to: W, value: tok(amount) });
    return hash;
  }
  buyEth(ts: number, eth: number, amount: number) {
    const hash = h();
    this.txs.push({ hash, blockNumber: ts, timestamp: ts, from: W, to: ROUTER, value: wei(eth), status: "success" });
    this.tts.push({ hash, blockNumber: ts, timestamp: ts, token: TKN, symbol: "TKN", decimals: 18, from: POOL, to: W, value: tok(amount) });
    return hash;
  }
  sellUsdc(ts: number, amount: number, usd: number, token = TKN, sym = "TKN") {
    const hash = h();
    this.txs.push({ hash, blockNumber: ts, timestamp: ts, from: W, to: ROUTER, value: "0", status: "success" });
    this.tts.push({ hash, blockNumber: ts, timestamp: ts, token, symbol: sym, decimals: 18, from: W, to: POOL, value: tok(amount) });
    this.tts.push({ hash, blockNumber: ts, timestamp: ts, token: USDC, symbol: "USDC", decimals: 6, from: POOL, to: W, value: tok(usd, 6) });
    return hash;
  }
  sellEth(ts: number, amount: number, eth: number) {
    const hash = h();
    this.txs.push({ hash, blockNumber: ts, timestamp: ts, from: W, to: ROUTER, value: "0", status: "success" });
    this.tts.push({ hash, blockNumber: ts, timestamp: ts, token: TKN, symbol: "TKN", decimals: 18, from: W, to: POOL, value: tok(amount) });
    this.internal.push({ hash, blockNumber: ts, timestamp: ts, from: ROUTER, to: W, value: wei(eth) });
    return hash;
  }
  history(complete = true): WalletHistory {
    return { wallet: W, network: NET, txs: this.txs, tokenTransfers: this.tts, internalTransfers: this.internal, coverage: cov(complete) };
  }
}

class FixedPrices implements PriceSource {
  name = "fixed";
  constructor(private eth = 2000, private token: (ts: number) => number | null = () => null) {}
  async historical(reqs: PriceRequest[]) {
    const m = new Map<string, PricePoint>();
    for (const r of reqs) {
      const v = r.asset === "native" ? this.eth : this.token(r.timestamp);
      if (v !== null) m.set(priceKey(r.asset, r.timestamp), { usd: v, source: "fixed", timestamp: r.timestamp });
    }
    return m;
  }
  async current(assets: string[]) {
    return new Map(assets.map((a) => [a, { usd: 3, source: "fixed", timestamp: T0 }] as const));
  }
}

const lookup = (eth = 2000) => (asset: string) => (asset === "native" ? { usd: eth, source: "fixed", timestamp: 0 } : undefined);

describe("units", () => {
  it("normalises raw integer strings", () => {
    expect(toUnits("1500000", 6)).toBe(1.5);
    expect(toUnits("1", 18)).toBe(1e-18);
    expect(toUnits("123000000000000000000", 18)).toBe(123);
    expect(toUnits("0", 18)).toBe(0);
  });
  it("shrinks small samples toward 50", () => {
    expect(shrink(100, 0)).toBe(50);
    expect(shrink(100, 10)).toBe(75);
    expect(shrink(0, 90)).toBeCloseTo(5);
  });
});

describe("classification", () => {
  it("identifies swaps, wraps, transfers, airdrops and failed txs", () => {
    const b = new Builder();
    const swap = b.buyUsdc(T0, 1000, 500);
    const wrap = h();
    b.txs.push({ hash: wrap, blockNumber: 1, timestamp: T0 + 10, from: W, to: WETH, value: wei(1), status: "success" });
    b.tts.push({ hash: wrap, blockNumber: 1, timestamp: T0 + 10, token: WETH, symbol: "WETH", decimals: 18, from: WETH, to: W, value: wei(1) });
    const send = h();
    b.txs.push({ hash: send, blockNumber: 2, timestamp: T0 + 20, from: W, to: FRIEND, value: wei(0.5), status: "success" });
    const drop = h();
    b.tts.push({ hash: drop, blockNumber: 3, timestamp: T0 + 30, token: SPAM, symbol: "SPAM", decimals: 18, from: "0x0000000000000000000000000000000000000000", to: W, value: tok(1000) });
    const failed = h();
    b.txs.push({ hash: failed, blockNumber: 4, timestamp: T0 + 40, from: W, to: ROUTER, value: wei(3), status: "failed" });
    const nodec = h();
    b.tts.push({ hash: nodec, blockNumber: 5, timestamp: T0 + 50, token: "0x7777777777777777777777777777777777777777", from: FRIEND, to: W, value: "5" });

    const r = classifyHistory(b.history());
    const cat = Object.fromEntries(r.txs.map((t) => [t.hash, t.category]));
    expect(cat[swap]).toBe("swap");
    expect(cat[wrap]).toBe("wrap");
    expect(cat[send]).toBe("transfer_out");
    expect(cat[drop]).toBe("mint");
    expect(cat[failed]).toBe("failed");
    expect(r.swaps).toHaveLength(1);
    expect(r.swaps[0]!.sold[0]!.asset.kind).toBe("stable");
    expect(r.unknownDecimalsTokens).toEqual(["0x7777777777777777777777777777777777777777"]);
  });

  it("nets native received through internal transactions on sells", () => {
    const b = new Builder();
    const sell = b.sellEth(T0, 100, 0.25);
    const r = classifyHistory(b.history());
    const s = r.swaps.find((x) => x.hash === sell)!;
    expect(s.bought[0]!.asset.kind).toBe("native");
    expect(s.bought[0]!.amount).toBeCloseTo(0.25);
  });
});

describe("FIFO ledger", () => {
  it("computes realised PnL, holding time and win/loss from matched lots", () => {
    const b = new Builder();
    b.buyUsdc(T0, 1000, 1000); // $1
    b.buyUsdc(T0 + DAY, 2000, 1000); // $2
    b.sellUsdc(T0 + 3 * DAY, 1500, 4500); // $3 → lot1 (1000 @ 1) + 500 of lot2 (@ 2)
    b.sellUsdc(T0 + 5 * DAY, 500, 500); // $1 → rest of lot2 @ 2
    const c = classifyHistory(b.history());
    const l = runLedger(c.swaps, c.txs, lookup());
    const sells = l.trades.filter((t) => t.side === "sell");
    expect(sells[0]!.realizedPnlUsd).toBeCloseTo(4500 - 1000 - 1000);
    expect(sells[0]!.holdingSeconds).toBeCloseTo((1000 * 3 * DAY + 500 * 2 * DAY) / 1500);
    expect(sells[1]!.realizedPnlUsd).toBeCloseTo(500 - 1000);
    expect(l.positions).toHaveLength(1);
    const p = l.positions[0]!;
    expect(p.status).toBe("closed");
    expect(p.realizedPnlUsd).toBeCloseTo(2000);
    expect(p.realizedRoi).toBeCloseTo(2000 / 3000);
    expect(p.exitStyle).toBe("gradual");
    expect(p.avgEntryPriceUsd).toBeCloseTo(1.5);
  });

  it("values native legs with the historical ETH price", () => {
    const b = new Builder();
    b.buyEth(T0, 1, 1000); // 1 ETH @ 2000 = $2000
    b.sellEth(T0 + DAY, 1000, 1.5); // $3000
    const c = classifyHistory(b.history());
    const l = runLedger(c.swaps, c.txs, lookup(2000));
    expect(l.trades[0]!.usdValue).toBeCloseTo(2000);
    expect(l.trades[0]!.priceBasis).toBe("native-leg");
    expect(l.positions[0]!.realizedPnlUsd).toBeCloseTo(1000);
  });

  it("leaves PnL unavailable when the ETH price is missing (never zero)", () => {
    const b = new Builder();
    b.buyEth(T0, 1, 1000);
    b.sellEth(T0 + DAY, 1000, 1.5);
    const c = classifyHistory(b.history());
    const l = runLedger(c.swaps, c.txs, () => undefined);
    expect(l.trades[0]!.usdValue).toBeNull();
    expect(l.positions[0]!.realizedPnlUsd).toBeNull();
  });

  it("flags sells that exceed reconstructed holdings", () => {
    const b = new Builder();
    b.buyUsdc(T0, 100, 100);
    b.sellUsdc(T0 + DAY, 300, 600);
    const c = classifyHistory(b.history(false));
    const l = runLedger(c.swaps, c.txs, lookup());
    expect(l.unmatchedSells).toBe(1);
    expect(l.trades[1]!.realizedPnlUsd).toBeNull();
    expect(l.trades[1]!.unmatchedAmount).toBeCloseTo(200);
  });

  it("ignores unsolicited airdrops that are never traded", () => {
    const b = new Builder();
    b.tts.push({ hash: h(), blockNumber: 1, timestamp: T0, token: SPAM, symbol: "SPAM", decimals: 18, from: FRIEND, to: W, value: tok(1e6) });
    b.buyUsdc(T0 + 10, 100, 100);
    const c = classifyHistory(b.history());
    const l = runLedger(c.swaps, c.txs, lookup());
    expect(l.positions.map((p) => p.token.symbol)).toEqual(["TKN"]);
  });

  it("tracks token→token swaps as a sell and a buy valued by market price", () => {
    const b = new Builder();
    const OTHER = "0x8888888888888888888888888888888888888888";
    const hash = h();
    b.txs.push({ hash, blockNumber: 1, timestamp: T0, from: W, to: ROUTER, value: "0", status: "success" });
    b.tts.push({ hash, blockNumber: 1, timestamp: T0, token: TKN, symbol: "TKN", decimals: 18, from: W, to: POOL, value: tok(10) });
    b.tts.push({ hash, blockNumber: 1, timestamp: T0, token: OTHER, symbol: "OTH", decimals: 18, from: POOL, to: W, value: tok(20) });
    const c = classifyHistory(b.history());
    const l = runLedger(c.swaps, c.txs, (a) => (a === TKN ? { usd: 5, source: "m", timestamp: T0 } : undefined));
    expect(l.trades.map((t) => [t.side, t.token.symbol, t.usdValue])).toEqual([
      ["sell", "TKN", 50],
      ["buy", "OTH", 50],
    ]);
    expect(l.trades[1]!.priceBasis).toBe("counter-leg");
  });
});

describe("profile", () => {
  it("builds a full profile with explicit unavailable metrics on sparse data", async () => {
    const b = new Builder();
    b.buyUsdc(T0, 100, 100);
    const p = await buildProfile(b.history(), new FixedPrices(), { now: T0 + 10 * DAY });
    expect(p.metrics.realizedPnlUsd.value).toBeNull();
    expect(p.metrics.realizedPnlUsd.reason).toMatch(/No token sells/);
    expect(p.metrics.winRate.value).toBeNull();
    expect(p.scores.profitability.value).toBeNull();
    expect(p.scores.profitability.confidence).toBe("insufficient");
    expect(p.metrics.unrealizedPnlUsd.value).toBeCloseTo(100 * 3 - 100);
    expect(p.dataMode).toBe("live");
  });

  it("requires repeated evidence before assigning Smart Money Candidate", async () => {
    const b = new Builder();
    // one spectacular trade only
    b.buyUsdc(T0, 1000, 1000);
    b.sellUsdc(T0 + 2 * DAY, 1000, 50_000);
    const p = await buildProfile(b.history(), new FixedPrices(2000, (ts) => (ts < T0 + DAY ? 1 : 50)), { now: T0 + 60 * DAY });
    expect(p.metrics.winRate.value).toBe(1);
    expect(p.classifications.map((c) => c.key)).not.toContain("smart-money-candidate");
    const smc = p.scores.profitability;
    expect(smc.confidence === "insufficient" || smc.sampleSize < 10).toBe(true);
  });

  it("does not score an activity trend or claim reactivation without a 120-day baseline", async () => {
    const b = new Builder();
    for (let d = 0; d < 12; d++) {
      b.buyUsdc(T0 + d * DAY, 100, 100);
      b.sellUsdc(T0 + d * DAY + 3600, 100, 110);
    }
    const truncated = await buildProfile(b.history(false), new FixedPrices(), { now: T0 + 14 * DAY });
    expect(truncated.scores.activity.components.find((c) => c.key === "trend")!.value).toBeNull();
    expect(truncated.behavior.find((f) => f.key === "activityChange")!.verdict).toBe("Baseline unavailable");
    // complete but only 14 days old: still no baseline
    const young = await buildProfile(b.history(true), new FixedPrices(), { now: T0 + 14 * DAY });
    expect(young.scores.activity.components.find((c) => c.key === "trend")!.value).toBeNull();
    // complete and observed for 130 days: the trend is scored
    const complete = await buildProfile(b.history(true), new FixedPrices(), { now: T0 + 130 * DAY });
    expect(complete.scores.activity.components.find((c) => c.key === "trend")!.value).not.toBeNull();
    // 12 days of trading: consistency windows are days, not quarters
    expect(complete.scores.consistency.components.find((c) => c.key === "holdingStability")!.label).toMatch(/days$/);
  });

  it("marks first-seen as a lower bound when history is truncated", async () => {
    const b = new Builder();
    b.buyUsdc(T0, 100, 100);
    const p = await buildProfile(b.history(false), new FixedPrices(), { now: T0 + DAY });
    expect(p.metrics.firstSeenIsLowerBound).toBe(true);
    expect(p.quality.warnings.join(" ")).toMatch(/most recent part/);
  });

  it("survives a failing price source by degrading metrics", async () => {
    const b = new Builder();
    b.buyEth(T0, 1, 1000);
    b.sellEth(T0 + DAY, 1000, 2);
    const failing: PriceSource = { name: "down", historical: async () => { throw new Error("503"); }, current: async () => { throw new Error("503"); } };
    const p = await buildProfile(b.history(), failing, { now: T0 + 2 * DAY });
    expect(p.metrics.realizedPnlUsd.value).toBeNull();
    expect(p.quality.warnings.some((w) => /unavailable: 503/.test(w))).toBe(true);
  });

  it("computes activity metrics from wallet-initiated activity", () => {
    const b = new Builder();
    b.buyUsdc(T0, 100, 100);
    b.buyUsdc(T0 + 2 * DAY, 100, 100);
    const c = classifyHistory(b.history());
    const l = runLedger(c.swaps, c.txs, lookup());
    const m = computeMetrics(c.txs, l.trades, l.positions, cov());
    expect(m.activeDays).toBe(2);
    expect(m.swaps).toBe(2);
    expect(m.tokensTraded).toBe(1);
    expect(m.hourOfDay.reduce((a, x) => a + x, 0)).toBe(2);
  });
});

describe("alerts", () => {
  it("emits alerts only for new activity, referencing transactions", async () => {
    const b = new Builder();
    b.buyUsdc(T0, 100, 100);
    const p1 = await buildProfile(b.history(), new FixedPrices(), { now: T0 + DAY });
    const snap = snapshotOf(p1);
    const big = b.buyUsdc(T0 + 2 * DAY, 30_000, 100, "0x9999999999999999999999999999999999999999", "NEW");
    b.sellUsdc(T0 + 2 * DAY + 60, 150, 200);
    const p2 = await buildProfile(b.history(), new FixedPrices(), { now: T0 + 3 * DAY });
    const alerts = diffProfiles(snap, p2, DEFAULT_THRESHOLDS);
    const kinds = alerts.map((a) => a.kind);
    expect(kinds).toContain("NEW_TOKEN");
    expect(kinds).toContain("LARGE_TX");
    expect(kinds).toContain("DISPOSAL");
    expect(alerts.find((a) => a.kind === "LARGE_TX")!.hash).toBe(big);
    // re-running against the new snapshot produces nothing new
    expect(diffProfiles(snapshotOf(p2), p2).filter((a) => a.kind !== "BEHAVIOR_CHANGE")).toHaveLength(0);
  });
});
