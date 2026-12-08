import { describe, expect, it } from "vitest";
import { buildGraph, classifyHistory, lookupPayouts, payoutsFromTransfers, routedSellCandidates, runLedger, type Coverage, type HistTokenTransfer, type HistTx, type NetworkContext, type WalletHistory } from "../src/index";

const W = "0x1111111111111111111111111111111111111111";
const ROUTER = "0x2222222222222222222222222222222222222222";
const POOL_MANAGER = "0x000000000004444c5dc75cb358380d2e3de08a90";
const POOL2 = "0x3333333333333333333333333333333333333333";
const COLLECTOR = "0x4444444444444444444444444444444444444444";
const FEE = "0x7777777777777777777777777777777777777777";
const FRIEND = "0x8888888888888888888888888888888888888888";
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const TKN = "0x5555555555555555555555555555555555555555";
const T0 = 1_700_000_000;

const NET: NetworkContext = { chainId: 1, slug: "ethereum", name: "Ethereum", nativeSymbol: "ETH", wrappedNative: WETH, stablecoins: [{ address: USDC, symbol: "USDC", decimals: 6 }], explorerUrl: "https://eth.blockscout.com" };
const cov: Coverage = { complete: true, providers: ["test"], fetchedAt: T0 + 1000, oldestTimestamp: T0, newestTimestamp: T0 + 900, truncated: { txs: false, tokenTransfers: false, internal: false }, counts: { txs: 0, tokenTransfers: 0, internal: 0 }, notes: [] };
const tok = (amt: number, d = 18) => (BigInt(Math.round(amt * 1e6)) * 10n ** BigInt(d - 6)).toString();
const H = (i: number) => "0x" + i.toString(16).padStart(64, "0");

/** Buy 1000 TKN for 1000 USDC, then send it all into ROUTER with proceeds paid elsewhere; plus a direct transfer to FRIEND. */
function history(): WalletHistory {
  const txs: HistTx[] = [
    { hash: H(1), blockNumber: 1, timestamp: T0, from: W, to: ROUTER, value: "0", status: "success" },
    { hash: H(2), blockNumber: 2, timestamp: T0 + 100, from: W, to: ROUTER, value: "0", status: "success", method: "execute" },
    { hash: H(3), blockNumber: 3, timestamp: T0 + 200, from: W, to: TKN, value: "0", status: "success", method: "transfer" },
  ];
  const tts: HistTokenTransfer[] = [
    { hash: H(1), blockNumber: 1, timestamp: T0, token: USDC, symbol: "USDC", decimals: 6, from: W, to: POOL2, value: tok(1000, 6) },
    { hash: H(1), blockNumber: 1, timestamp: T0, token: TKN, symbol: "TKN", decimals: 18, from: POOL2, to: W, value: tok(1000) },
    { hash: H(2), blockNumber: 2, timestamp: T0 + 100, token: TKN, symbol: "TKN", decimals: 18, from: W, to: POOL_MANAGER, value: tok(900) },
    { hash: H(3), blockNumber: 3, timestamp: T0 + 200, token: TKN, symbol: "TKN", decimals: 18, from: W, to: FRIEND, value: tok(100) },
  ];
  return { wallet: W, network: NET, txs, tokenTransfers: tts, internalTransfers: [], coverage: cov };
}

describe("routed sells", () => {
  it("selects token sends into contracts, never direct ERC-20 transfers", () => {
    const h = history();
    expect(routedSellCandidates(h, classifyHistory(h).txs)).toEqual([H(2)]);
  });

  it("keeps payouts to final recipients only (fee split counted, multi-hop pools and the router excluded)", () => {
    const legs = {
      internal: [
        { from: POOL_MANAGER, to: ROUTER, value: "1" }, // router is excluded
        { from: ROUTER, to: COLLECTOR, value: tok(0.99) },
        { from: ROUTER, to: FEE, value: tok(0.01) },
      ],
      tokens: [
        { token: TKN, from: W, to: POOL_MANAGER, value: tok(900) },
        { token: WETH, symbol: "WETH", decimals: 18, from: POOL2, to: POOL_MANAGER, value: tok(5) }, // PoolManager also sends: an intermediary
        { token: USDC, symbol: "USDC", decimals: 6, from: POOL2, to: "0x0000000000000000000000000000000000000000", value: tok(1, 6) }, // burn address excluded
      ],
    };
    const out = payoutsFromTransfers(H(2), W, ROUTER, legs, NET);
    expect(out.map((p) => [p.to, p.asset, p.value])).toEqual([
      [COLLECTOR, "native", tok(0.99)],
      [FEE, "native", tok(0.01)],
    ]);
  });

  it("returns nothing when no quote asset reaches a final recipient (e.g. staking deposit)", () => {
    expect(payoutsFromTransfers(H(2), W, ROUTER, { internal: [], tokens: [{ token: TKN, from: W, to: ROUTER, value: tok(900) }] }, NET)).toEqual([]);
  });

  it("turns a routed send into a priced sell with realised PnL and a proceeds-recipient link", () => {
    const h = history();
    h.payouts = [
      { hash: H(2), to: COLLECTOR, asset: USDC, symbol: "USDC", decimals: 6, value: tok(1782, 6) },
      { hash: H(2), to: FEE, asset: USDC, symbol: "USDC", decimals: 6, value: tok(18, 6) },
    ];
    const cls = classifyHistory(h);
    expect(cls.txs.find((t) => t.hash === H(2))!.category).toBe("swap");
    expect(cls.swaps.find((s) => s.hash === H(2))!.proceedsTo).toBe(COLLECTOR);
    const ledger = runLedger(cls.swaps, cls.txs, () => undefined);
    const sell = ledger.trades.find((t) => t.side === "sell")!;
    expect(sell.usdValue).toBeCloseTo(1800);
    expect(sell.proceedsTo).toBe(COLLECTOR);
    // 900 tokens at $1 cost, sold for $1800
    expect(sell.realizedPnlUsd).toBeCloseTo(900);
    const g = buildGraph(h, cls.txs, ledger.trades, () => undefined);
    const edge = g.edges.find((e) => e.target === COLLECTOR)!;
    expect(edge.basis).toBe("observed");
    expect(edge.signals.map((s) => s.type)).toContain("sale-proceeds-recipient");
  });

  it("without payouts the send stays a transfer out", () => {
    const h = history();
    const cls = classifyHistory(h);
    expect(cls.txs.find((t) => t.hash === H(2))!.category).toBe("transfer_out");
    expect(cls.swaps.some((s) => s.hash === H(2))).toBe(false);
  });

  it("looks up newest candidates first, within the limit, and counts failures", async () => {
    const h = history();
    const calls: string[] = [];
    const r = await lookupPayouts(h, [H(9), H(2)], async (hash) => {
      calls.push(hash);
      if (hash === H(9)) throw new Error("boom");
      return { internal: [{ from: ROUTER, to: COLLECTOR, value: tok(1) }], tokens: [] };
    }, { limit: 1 });
    expect(calls).toEqual([H(9)]);
    expect(r).toMatchObject({ looked: 1, candidates: 2, failed: 1, payouts: [] });
  });
});

describe("address-poisoning look-alike tokens", () => {
  it("flags non-ASCII imitations of native, wrapped and stablecoin symbols only", async () => {
    const { isSpoofSymbol } = await import("../src/index");
    for (const s of ["UСDT", "ΈTH", "ЕТĤ", "UЅDC", "WΕTH", "ETҢ", "ETH", "eth"]) expect(isSpoofSymbol(s, { ...NET, stablecoins: [...NET.stablecoins, { address: "0xdac17f958d2ee523a2206206994597c13d831ec7", symbol: "USDT", decimals: 6 }] })).toBe(true);
    for (const s of ["USDC", "WETH", "PEPE", "日本円", "Ꮪ", "ETHX", undefined]) expect(isSpoofSymbol(s, NET)).toBe(false);
  });

  it("ignores their forged transfers and reports them", () => {
    const h = history();
    const FAKE = "0x9999999999999999999999999999999999999999";
    h.txs.push({ hash: H(7), blockNumber: 7, timestamp: T0 + 300, from: "0xabababababababababababababababababababab", to: FAKE, value: "0", status: "success" });
    h.tokenTransfers.push({ hash: H(7), blockNumber: 7, timestamp: T0 + 300, token: FAKE, symbol: "UЅDC", decimals: 6, from: W, to: "0x1111111111111111111111111111111111111112", value: tok(94, 6) });
    const cls = classifyHistory(h);
    expect(cls.spoofTokens).toEqual([FAKE]);
    expect(cls.txs.find((t) => t.hash === H(7))!.deltas).toEqual([]);
  });
});

describe("receipt-token deposits, withdrawals and bridges", () => {
  const ZERO = "0x0000000000000000000000000000000000000000";
  const AUSDC = "0x98c23e9d8f34fefb1b7bd6a91b7ff122f4e16f5c";
  const PAIR = "0x1212121212121212121212121212121212121212";
  const MEME = "0x3434343434343434343434343434343434343434";
  const base = (): WalletHistory => ({ wallet: W, network: NET, txs: [], tokenTransfers: [], internalTransfers: [], coverage: cov });
  const tx = (h: WalletHistory, i: number, to: string, extra: Partial<HistTx> = {}) => h.txs.push({ hash: H(i), blockNumber: i, timestamp: T0 + i, from: W, to, value: "0", status: "success", ...extra });
  const tt = (h: WalletHistory, i: number, token: string, symbol: string, from: string, to: string, amount: number, decimals = 18) =>
    h.tokenTransfers.push({ hash: H(i), blockNumber: i, timestamp: T0 + i, token, symbol, decimals, from, to, value: tok(amount, decimals) });

  it("classifies a lending deposit and withdrawal (minted / burned receipt) instead of a buy and sell", async () => {
    const { summarizeDefi } = await import("../src/index");
    const h = base();
    tx(h, 1, ROUTER);
    tt(h, 1, USDC, "USDC", W, AUSDC, 1000, 6);
    tt(h, 1, AUSDC, "aEthUSDC", ZERO, W, 1000, 6);
    tx(h, 2, ROUTER);
    tt(h, 2, AUSDC, "aEthUSDC", W, ZERO, 1000, 6);
    tt(h, 2, USDC, "USDC", AUSDC, W, 1010, 6);
    const cls = classifyHistory(h);
    expect(cls.txs.map((t) => t.category)).toEqual(["deposit", "withdraw"]);
    expect(cls.swaps).toEqual([]);
    const d = summarizeDefi(cls.txs);
    expect(d).toMatchObject({ deposits: 1, withdrawals: 1, liquidityAdds: 0 });
    expect(d.protocols[0]).toMatchObject({ contract: AUSDC, receipt: "aEthUSDC", kind: "single-asset", assets: ["USDC"] });
  });

  it("classifies a two-asset LP mint as a liquidity add", async () => {
    const { summarizeDefi } = await import("../src/index");
    const h = base();
    tx(h, 1, ROUTER);
    tt(h, 1, USDC, "USDC", W, PAIR, 1000, 6);
    tt(h, 1, TKN, "TKN", W, PAIR, 500);
    tt(h, 1, PAIR, "UNI-V2", ZERO, W, 10);
    const cls = classifyHistory(h);
    expect(cls.txs[0]!.category).toBe("deposit");
    expect(summarizeDefi(cls.txs)).toMatchObject({ liquidityAdds: 1, protocols: [{ kind: "liquidity", assets: ["USDC", "TKN"] }] });
  });

  it("keeps a bonding-curve purchase (token minted on buy) as a swap", () => {
    const h = base();
    tx(h, 1, MEME, { value: tok(1) });
    tt(h, 1, MEME, "MEME", ZERO, W, 1_000_000);
    const cls = classifyHistory(h);
    expect(cls.txs[0]!.category).toBe("swap");
    expect(cls.swaps).toHaveLength(1);
  });

  it("marks a send through a bridge method as a probable bridge, not a routed-sell candidate", async () => {
    const { summarizeDefi } = await import("../src/index");
    const h = base();
    tx(h, 1, ROUTER, { value: tok(2), method: "bridgeETHTo" });
    const cls = classifyHistory(h);
    expect(cls.txs[0]!.category).toBe("bridge_out");
    expect(routedSellCandidates(h, cls.txs)).toEqual([]);
    expect(summarizeDefi(cls.txs)).toMatchObject({ bridgeOut: 1, bridges: [{ method: "bridgeETHTo", count: 1 }] });
  });
});
