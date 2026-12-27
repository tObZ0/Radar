import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { parseEther, parseEventLogs, zeroAddress, type Address } from "viem";
import { deployAll } from "../../scripts/deploy-lib.ts";
import { curveBuy, curveSell, fairBuy, fairSell, poolBuy, poolSell, progressBps, SUPPLY, TOKENS_PER_SHARE, type MarketState } from "../../src/lib/math.ts";
import { keysFromSeed, permitDigest, hashTerms, verifyDigest } from "../../src/lib/permit.ts";
import { chain, curveAbi, DEAD, distributorAbi, factoryAbi, fairAbi, FAR, gateAbi, keys, mockStockAbi, pairAbi, routerAbi, setup, tokenAbi } from "./helpers.ts";

type Ctx = Awaited<ReturnType<typeof setup>>;
const E = parseEther;
const reverts = (p: Promise<unknown>, name: string) => assert.rejects(p, (e: Error) => { assert.match(String((e as { message: string }).message), new RegExp(name)); return true; });

describe("permits", () => {
  let c: Ctx;
  before(async () => { c = await setup(); });
  const create = (t: unknown, p: unknown, from = c.creator) => c.send(from, c.d.factory, factoryAbi, "createLaunch", [t, p]);

  it("issues a launch at an address with the platform suffix", async () => {
    const l = await c.launch("taxfree");
    assert.match(l.token, /d565$/i);
    assert.equal(await c.bal(l.token, l.market), SUPPLY);
    assert.equal(await c.read(l.token, tokenAbi, "name"), "Harbor Grid");
  });
  it("rejects every changed term", async () => {
    const t = await c.terms("taxed");
    const p = await c.permitFor(t);
    for (const change of [{ name: "Other" }, { symbol: "OTH" }, { buyTaxBps: 300 }, { sellTaxBps: 100 }, { metadataHash: `0x${"ab".repeat(32)}` }, { kind: 0, buyTaxBps: 0, sellTaxBps: 0 }, { quote: c.d.quotes[1].address, target: E("150") }]) {
      await reverts(create({ ...t, ...change }, p), "InvalidPermit");
    }
    assert.equal(await c.read(c.d.gate, gateAbi, "check", [hashTerms(t), p.permitId, p.expiresAt, p.signature]), true);
    await create(t, p);
    assert.equal(await c.read(c.d.gate, gateAbi, "check", [hashTerms(t), p.permitId, p.expiresAt, p.signature]), false);
  });
  it("uses each permit once", async () => {
    const t = await c.terms("taxfree"); const p = await c.permitFor(t);
    await create(t, p);
    await reverts(create(t, p), "PermitAlreadyUsed");
  });
  it("rejects expired permits, other signers, other senders and direct consumption", async () => {
    const t = await c.terms("taxfree");
    await reverts(create(t, await c.permitFor(t, { expiresAt: 1n })), "PermitExpired");
    await reverts(create(t, await c.permitFor(t, { secretKey: keysFromSeed(`0x${"22".repeat(32)}`).secretKey })), "InvalidPermit");
    const p = await c.permitFor(t);
    await reverts(create(t, p, c.alice), "OnlyCreator");
    await reverts(create(t, { ...p, signature: p.signature.slice(0, -2) }), "InvalidPermit");
    await reverts(c.send(c.alice, c.d.gate, gateAbi, "consume", [hashTerms(t), p.permitId, p.expiresAt, p.signature]), "NotFactory");
  });
  it("validates terms even with a valid permit", async () => {
    const bad: [Parameters<Ctx["terms"]>[0], object, string][] = [
      ["taxed", { buyTaxBps: 501 }, "BadTax"], ["taxed", { sellTaxBps: 99 }, "BadTax"], ["taxfree", { buyTaxBps: 100 }, "BadTax"],
      ["taxfree", { maxSharesPerWallet: 5 }, "BadWalletLimit"], ["fair", { maxSharesPerWallet: 1001 }, "BadWalletLimit"], ["taxfree", { name: "" }, "BadText"],
      ["taxfree", { symbol: "TOOLONGTICK" }, "BadText"], ["taxfree", { target: 1000n }, "TargetMismatch"], ["taxfree", { quote: c.alice }, "QuoteNotListed"],
      ["taxfree", { salt: `0x${"00".repeat(32)}` }, "BadSuffix"],
    ];
    for (const [k, over, err] of bad) { const t = await c.terms(k, over); await reverts(create(t, await c.permitFor(t)), err); }
  });
  it("matches the TypeScript digest and stored key, and rotates keys", async () => {
    const t = await c.terms("taxfree"); const p = await c.permitFor(t);
    const digest = permitDigest({ chainId: 31337, gate: c.d.gate, factory: c.d.factory }, hashTerms(t), p.permitId, p.expiresAt);
    assert.equal(await c.read(c.d.gate, gateAbi, "digestOf", [hashTerms(t), p.permitId, p.expiresAt]), digest);
    const key = await c.read<`0x${string}`>(c.d.gate, gateAbi, "platformKey");
    assert.ok(verifyDigest(digest, p.signature, key));
    await reverts(c.send(c.alice, c.d.gate, gateAbi, "rotateKey", [key]), "OwnableUnauthorizedAccount");
    const next = keysFromSeed(`0x${"33".repeat(32)}`);
    await c.send(c.owner, c.d.gate, gateAbi, "rotateKey", [`0x${Buffer.from(next.publicKey).toString("hex")}`]);
    await reverts(create(t, p), "InvalidPermit");
  });
  it("fails closed when no verifier exists at the configured address", async () => {
    // The precompile address holds nothing on this chain, so calls to it return empty data.
    const d = await deployAll(c.pub as never, c.wallet as never, c.owner, chain, { publicKey: keys.publicKey, usePrecompile: true });
    const t = await c.terms("taxfree"); const p = await c.permitFor(t);
    assert.equal(await c.read(d.gate, gateAbi, "check", [hashTerms(t), p.permitId, p.expiresAt, p.signature]), false);
  });
});

describe("curve launches", () => {
  let c: Ctx;
  before(async () => { c = await setup(); });
  const buy = (l: { market: Address }, who: Address, v: bigint, min = 0n) => c.send(who, l.market, curveAbi, "buy", [v, min, FAR], v);

  it("matches the TypeScript maths and splits the 1% fee 0.30 / 0.70", async () => {
    const l = await c.launch("taxfree");
    let s: MarketState = { kind: "taxfree", target: E("300"), raised: 0n, sold: 0n };
    for (const [who, v] of [[c.alice, E("1")], [c.bob, 123456789012345678n], [c.alice, E("40.5")]] as const) {
      const q = curveBuy(s, v); const r = await buy(l, who, v);
      const [ev] = parseEventLogs({ abi: curveAbi, logs: r.logs, eventName: "Trade" });
      assert.equal(ev.args.tokenAmount, q.tokenAmount); assert.equal(ev.args.raisedAfter, q.raised); assert.equal(ev.args.soldAfter, q.sold);
      assert.equal(ev.args.creatorFee, (q.fee * 30n) / 100n); assert.equal(ev.args.creatorFee + ev.args.platformFee, v / 100n);
      s = { ...s, raised: q.raised, sold: q.sold };
    }
    const half = (await c.bal(l.token, c.alice)) / 2n;
    const q = curveSell(s, half); const before = await c.pub.getBalance({ address: c.alice });
    const r = await c.send(c.alice, l.market, curveAbi, "sell", [half, q.quoteAmount, FAR]);
    assert.equal(await c.pub.getBalance({ address: c.alice }), before + q.quoteAmount - r.gasUsed * r.effectiveGasPrice);
    assert.equal(await c.read(l.market, curveAbi, "raised"), q.raised);
    // Everything the market owes is backed by quote it holds.
    const [raised, cf, pf] = await Promise.all(["raised", "creatorFeesOwed", "platformFeesOwed"].map((f) => c.read<bigint>(l.market, curveAbi, f)));
    assert.equal(await c.bal(c.d.wokb, l.market), raised + cf + pf);
  });
  it("enforces slippage, deadline, amount and pre-graduation transfer rules", async () => {
    const l = await c.launch("taxfree");
    await reverts(buy(l, c.alice, E("1"), SUPPLY), "Slippage");
    await reverts(c.send(c.alice, l.market, curveAbi, "buy", [E("1"), 0n, 1n], E("1")), "Expired");
    await reverts(c.send(c.alice, l.market, curveAbi, "buy", [E("1"), 0n, FAR], E("2")), "WrongNativeAmount");
    await buy(l, c.alice, E("1"));
    await reverts(c.send(c.alice, l.token, tokenAbi, "transfer", [c.bob, 1n]), "TradingNotOpen");
    await reverts(c.send(c.alice, l.token, tokenAbi, "transfer", [l.pair, 1n]), "TradingNotOpen");
    await reverts(c.send(c.bob, l.token, tokenAbi, "marketPull", [c.alice, 1n]), "OnlyMarket");
    await reverts(c.send(c.bob, l.market, curveAbi, "claimCreatorFees"), "OnlyCreator");
  });
  it("graduates in the final buy: refund, pool at the curve price, liquidity burned, creator fee ends", async () => {
    const l = await c.launch("taxfree");
    await buy(l, c.alice, E("100"));
    // Donating quote to the empty pair must not block graduation.
    await c.send(c.bob, c.d.wokb, [{ type: "function", name: "deposit", inputs: [], outputs: [], stateMutability: "payable" }], "deposit", [], 1000n);
    await c.send(c.bob, c.d.wokb, tokenAbi, "transfer", [l.pair, 1000n]);
    await c.send(c.bob, l.pair, pairAbi, "sync");
    const before = await c.pub.getBalance({ address: c.bob });
    const r = await buy(l, c.bob, E("900"));
    const spent = before - (await c.pub.getBalance({ address: c.bob })) - r.gasUsed * r.effectiveGasPrice;
    assert.ok(spent > E("203") && spent < E("203.1"), `net spend ${spent}`);
    assert.equal(await c.read(l.market, curveAbi, "graduated"), true);
    const raised = await c.read<bigint>(l.market, curveAbi, "raised");
    assert.ok(raised >= E("300") - 10n && raised <= E("300") + 10n, `raised ${raised}`);
    assert.equal(await c.bal(l.token, l.pair), 200_000_000n * 10n ** 18n);
    const [supply, dead] = await Promise.all([c.read<bigint>(l.pair, pairAbi, "totalSupply"), c.bal(l.pair, DEAD)]);
    assert.equal(supply - dead, 1000n); // Uniswap's permanent minimum, held by the zero address
    await reverts(buy(l, c.alice, E("1")), "AlreadyGraduated");
    await c.send(c.creator, l.market, curveAbi, "claimCreatorFees");
    await c.send(c.alice, l.market, curveAbi, "payPlatform");
    assert.ok((await c.bal(c.d.wokb, c.treasury)) > 0n);
    assert.equal(await c.bal(c.d.wokb, l.market), 0n);
    const fees = await c.read(l.market, curveAbi, "creatorFeesTotal");
    await c.send(c.alice, c.d.v2Router, routerAbi, "swapExactETHForTokens", [0n, [c.d.wokb, l.token], c.alice, FAR], E("5"));
    assert.equal(await c.read(l.market, curveAbi, "creatorFeesTotal"), fees);
    await c.send(c.alice, l.token, tokenAbi, "transfer", [c.bob, 1n]);
  });
  it("can be fully unwound without running short", async () => {
    const l = await c.launch("taxfree");
    for (const [w, v] of [[c.alice, "3.3"], [c.bob, "77.7"], [c.creator, "0.000001"]] as const) await buy(l, w, E(v));
    for (const w of [c.bob, c.creator, c.alice]) await c.send(w, l.market, curveAbi, "sell", [await c.bal(l.token, w), 0n, FAR]);
    assert.equal(await c.read(l.market, curveAbi, "sold"), 0n);
    assert.ok((await c.read<bigint>(l.market, curveAbi, "raised")) < 10n);
  });
});

describe("taxed launches", () => {
  it("taxes pool trades only, and pays holders in the pricing token", async () => {
    const c = await setup();
    const l = await c.launch("taxed");
    await c.send(c.alice, l.market, curveAbi, "buy", [E("100"), 0n, FAR], E("100"));
    assert.equal(await c.bal(l.token, l.distributor), 0n); // no tax on the curve
    await c.send(c.bob, l.market, curveAbi, "buy", [E("400"), 0n, FAR], E("400"));
    const reserves = async () => { const [a, b] = await c.read<[bigint, bigint]>(l.pair, pairAbi, "getReserves"); return (await c.read<string>(l.pair, pairAbi, "token0")).toLowerCase() === l.token.toLowerCase() ? { t: a, q: b } : { t: b, q: a }; };

    let r = await reserves(); const b0 = await c.bal(l.token, c.creator);
    await c.send(c.creator, c.d.v2Router, routerAbi, "swapExactETHForTokensSupportingFeeOnTransferTokens", [0n, [c.d.wokb, l.token], c.creator, FAR], E("20"));
    const pb = poolBuy(r.q, r.t, E("20"), 200);
    assert.equal((await c.bal(l.token, c.creator)) - b0, pb.tokenAmount);
    assert.equal(await c.bal(l.token, l.distributor), pb.tax);

    // Wallet-to-wallet transfers are never taxed.
    await c.send(c.alice, l.token, tokenAbi, "transfer", [c.accounts[7], E("1000")]);
    assert.equal(await c.bal(l.token, c.accounts[7]), E("1000"));

    // A sell first converts earlier tax, then pays its own.
    await c.send(c.creator, l.token, tokenAbi, "approve", [c.d.v2Router, SUPPLY]);
    const amount = pb.tokenAmount / 2n;
    const rc = await c.send(c.creator, c.d.v2Router, routerAbi, "swapExactTokensForETHSupportingFeeOnTransferTokens", [amount, 0n, [l.token, c.d.wokb], c.creator, FAR]);
    const [ev] = parseEventLogs({ abi: distributorAbi, logs: rc.logs, eventName: "DividendsDistributed" });
    assert.ok(ev.args.toHolders > 0n);
    const gross = ev.args.toHolders + ev.args.toPlatform;
    assert.equal(ev.args.toPlatform, gross / 10n);
    r = await reserves();
    assert.ok(poolSell(r.q, r.t, amount, 400).quoteAmount > 0n);

    const holders = [c.alice, c.bob, c.creator, c.accounts[7]];
    const claims = await Promise.all(holders.map((h) => c.read<bigint>(l.distributor, distributorAbi, "claimable", [h])));
    const sum = claims.reduce((a, b) => a + b, 0n);
    assert.ok(sum <= ev.args.toHolders && ev.args.toHolders - sum < 10n);
    const before = await c.pub.getBalance({ address: c.alice });
    const cr = await c.send(c.alice, l.distributor, distributorAbi, "claim");
    assert.equal(await c.pub.getBalance({ address: c.alice }), before + claims[0] - cr.gasUsed * cr.effectiveGasPrice);
    await reverts(c.send(c.alice, l.distributor, distributorAbi, "claim"), "NothingToClaim");
    await c.send(c.bob, l.distributor, distributorAbi, "payPlatform");
    // Pool, market and burn address never earn.
    for (const x of [l.pair, l.market, DEAD]) assert.equal(await c.read(l.distributor, distributorAbi, "shares", [x]), 0n);
    // Moving tokens after a distribution does not move past earnings.
    const bobClaim = await c.read<bigint>(l.distributor, distributorAbi, "claimable", [c.bob]);
    await c.send(c.bob, l.token, tokenAbi, "transfer", [c.accounts[8], await c.bal(l.token, c.bob)]);
    assert.equal(await c.read(l.distributor, distributorAbi, "claimable", [c.bob]), bobClaim);
    assert.equal(await c.read(l.distributor, distributorAbi, "claimable", [c.accounts[8]]), 0n);
    await reverts(c.send(c.alice, l.distributor, distributorAbi, "sync", [c.alice, SUPPLY]), "OnlyToken");
  });
});

describe("Fair Launch priced in an ERC-20 stock token", () => {
  it("sells fixed-price shares, enforces the wallet limit and opens the pool at the same price", async () => {
    const c = await setup();
    const stock = c.d.quotes[1].address;
    const l = await c.launch("fair", { quote: stock, target: E("150"), maxSharesPerWallet: 400 });
    assert.equal(l.distributor, zeroAddress);
    let s: MarketState = { kind: "fair", target: E("150"), raised: 0n, sold: 0n };
    for (const w of [c.alice, c.bob, c.creator]) {
      await c.send(w, stock, mockStockAbi, "faucet");
      await c.send(w, stock, mockStockAbi, "approve", [l.market, E("1000")]);
    }
    const buy = (w: Address, n: bigint, max = E("1000")) => c.send(w, l.market, fairAbi, "buyShares", [n, max, FAR]);
    const q = fairBuy(s, 400n);
    await buy(c.alice, 400n, q.quoteAmount);
    assert.equal(await c.bal(stock, c.alice), E("100") - q.quoteAmount);
    assert.equal(await c.bal(l.token, c.alice), 400n * TOKENS_PER_SHARE);
    await reverts(buy(c.alice, 1n), "WalletLimit");
    await reverts(buy(c.bob, 10n, 1n), "Slippage");
    s = { ...s, raised: q.raised, sold: q.sold };
    const sq = fairSell(s, 100n);
    await c.send(c.alice, l.market, fairAbi, "sellShares", [100n, sq.quoteAmount, FAR]);
    assert.equal(await c.read(l.market, fairAbi, "raised"), sq.raised);
    await buy(c.bob, 400n);
    await reverts(buy(c.creator, 301n), "NotEnoughShares");
    await buy(c.creator, 300n);
    assert.equal(await c.read(l.market, fairAbi, "graduated"), true);
    assert.equal(progressBps("fair", await c.read<bigint>(l.market, fairAbi, "sold")), 10_000);
    assert.equal(await c.bal(stock, l.pair), E("150"));
    assert.equal(await c.bal(l.token, l.pair), SUPPLY / 2n);
  });
  it("refunds unused native OKB on share purchases", async () => {
    const c = await setup();
    const l = await c.launch("fair");
    const q = fairBuy({ kind: "fair", target: E("300"), raised: 0n, sold: 0n }, 5n);
    const before = await c.pub.getBalance({ address: c.alice });
    const r = await c.send(c.alice, l.market, fairAbi, "buyShares", [5n, E("10"), FAR], E("10"));
    assert.equal(before - (await c.pub.getBalance({ address: c.alice })) - r.gasUsed * r.effectiveGasPrice, q.quoteAmount);
  });
});
