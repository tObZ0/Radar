import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createWalletClient, custom, parseEther, parseUnits, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { startEvm, compileFixtures, account, type LocalEvm } from "./evm";
import { replayToken } from "../src/replay";
import type { ChainConfig } from "@radar/chains";

/**
 * Stages a complete token lifecycle on a real local EVM and replays it:
 * deploy → insider allocation → liquidity → snipers → organic buy →
 * insider sell → liquidity pull → deployer dump.
 */

let evm: LocalEvm;
let chain: ChainConfig;
let usd: Address;
let factory: Address;
let rug: Address;
let rugPair: Address;
let healthy: Address;
let deployBlock: bigint;
let launchBlock: bigint;
const art = compileFixtures();
const MAX = 2n ** 255n;

const KEYS: Hex[] = [
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
  "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a",
];
const viemChain = { id: 31337, name: "local", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["http://local"] } } } as const;

function wallet(pk: Hex) {
  const acc = privateKeyToAccount(pk);
  const w = createWalletClient({ account: acc, chain: viemChain, transport: custom(evm.provider) });
  return {
    address: acc.address,
    async write(address: Address, name: string, fn: string, args: unknown[] = []) {
      const hash = await w.writeContract({ address, abi: art[name]!.abi, functionName: fn, args, account: acc, chain: viemChain });
      await evm.client.waitForTransactionReceipt({ hash });
    },
  };
}

const getPair = (a: Address, b: Address) =>
  evm.client.readContract({ address: factory, abi: art.ReplayFactory!.abi, functionName: "getPair", args: [a, b] }) as Promise<Address>;

async function buy(w: ReturnType<typeof wallet>, pair: Address, usdIn: string) {
  await w.write(pair, "ReplayPair", "swap", [usd, parseUnits(usdIn, 18), w.address]);
}

beforeAll(async () => {
  evm = await startEvm();
  usd = await evm.deploy("ReplayToken", ["Test USD", "TUSD", parseUnits("10000000", 18)]);
  factory = await evm.deploy("ReplayFactory");
  chain = {
    ...evm.chain,
    stablecoins: [{ address: usd, symbol: "TUSD", decimals: 18 }],
    dexes: [{ id: "replayswap", name: "ReplaySwap", kind: "uniswap-v2", factory }],
    features: { ...evm.chain.features, dex: true },
  };
  const [insider, sniper1, sniper2, late] = KEYS.map(wallet) as [ReturnType<typeof wallet>, ReturnType<typeof wallet>, ReturnType<typeof wallet>, ReturnType<typeof wallet>];

  // fund buyers with gas + quote tokens before the token exists
  for (const w of [insider, sniper1, sniper2, late]) {
    const hash = await evm.wallet.sendTransaction({ to: w.address, value: parseEther("10"), account, chain: viemChain });
    await evm.client.waitForTransactionReceipt({ hash });
    await evm.write(usd, "ReplayToken", "transfer", [w.address, parseUnits("50000", 18)]);
  }

  // --- the rug -------------------------------------------------------------
  rug = await evm.deploy("ReplayToken", ["Rug Coin", "RUG", parseUnits("1000000", 18)]);
  deployBlock = await evm.client.getBlockNumber();
  await evm.write(rug, "ReplayToken", "transfer", [insider.address, parseUnits("50000", 18)]); // pre-launch allocation
  await evm.write(factory, "ReplayFactory", "createPair", [rug, usd]);
  rugPair = await getPair(rug, usd);
  await evm.write(rug, "ReplayToken", "approve", [rugPair, MAX]);
  await evm.write(usd, "ReplayToken", "approve", [rugPair, MAX]);
  for (const w of [insider, sniper1, sniper2, late]) {
    await w.write(usd, "ReplayToken", "approve", [rugPair, MAX]);
    await w.write(rug, "ReplayToken", "approve", [rugPair, MAX]);
  }
  const [a0, a1] = rug.toLowerCase() < usd.toLowerCase() ? [parseUnits("500000", 18), parseUnits("10000", 18)] : [parseUnits("10000", 18), parseUnits("500000", 18)];
  await evm.write(rugPair, "ReplayPair", "addLiquidity", [a0, a1]);
  launchBlock = await evm.client.getBlockNumber();
  await buy(sniper1, rugPair, "1000"); // launch + 1
  await buy(sniper2, rugPair, "500"); // launch + 2
  await evm.mine(6);
  await buy(late, rugPair, "2000");
  await evm.mine(2);
  await insider.write(rugPair, "ReplayPair", "swap", [rug, parseUnits("50000", 18), insider.address]);
  await evm.mine(2);
  await evm.write(rugPair, "ReplayPair", "removeLiquidity", [9500n, account.address]); // pull 95%
  await evm.write(rugPair, "ReplayPair", "swap", [rug, parseUnits("400000", 18), account.address]); // dump into what's left
  await evm.mine(3);

  // --- a healthy launch for contrast -----------------------------------------
  healthy = await evm.deploy("ReplayToken", ["Fine Coin", "FINE", parseUnits("1000000", 18)]);
  await evm.write(factory, "ReplayFactory", "createPair", [healthy, usd]);
  const hp = await getPair(healthy, usd);
  await evm.write(healthy, "ReplayToken", "approve", [hp, MAX]);
  await evm.write(usd, "ReplayToken", "approve", [hp, MAX]);
  const [h0, h1] = healthy.toLowerCase() < usd.toLowerCase() ? [parseUnits("500000", 18), parseUnits("10000", 18)] : [parseUnits("10000", 18), parseUnits("500000", 18)];
  await evm.write(hp, "ReplayPair", "addLiquidity", [h0, h1]);
  await late.write(usd, "ReplayToken", "approve", [hp, MAX]);
  await buy(late, hp, "300");
  await buy(late, hp, "200");
}, 60_000);
afterAll(async () => evm?.close());

describe("rug replay (real EVM)", () => {
  it("finds the deployment block and replays from it", async () => {
    const r = await replayToken(chain, evm.client, rug, { explorer: false });
    expect(r.deployment.available).toBe(true);
    if (r.deployment.available) {
      expect(r.deployment.value.block).toBe(Number(deployBlock));
      expect(r.deployment.value.deployer).toBe(account.address);
    }
    expect(r.window.fromBlock).toBe(Number(deployBlock));
    expect(r.window.startsAtDeployment).toBe(true);
    expect(r.pools).toHaveLength(1);
    expect(r.pools[0]!.address).toBe(rugPair);
    expect(r.primaryPool).toBe(0);
    expect(r.stats.launchBlock).toBe(Number(launchBlock));
  });

  it("reads the lifecycle as a liquidity pull with evidence", async () => {
    const r = await replayToken(chain, evm.client, rug, { explorer: false });
    expect(r.verdict.pattern).toBe("liquidity_pulled");
    expect(r.verdict.severity).toBe("critical");
    const kinds = r.moments.map((m) => m.kind);
    for (const k of ["deployed", "liquidity_added", "first_buy", "snipers", "peak_price", "liquidity_removed", "liquidity_collapse", "price_collapse", "big_sell"] as const) expect(kinds).toContain(k);
    for (const id of r.verdict.evidence) expect(r.moments.some((m) => m.id === id)).toBe(true);

    const pull = r.moments.find((m) => m.kind === "liquidity_removed")!;
    expect(pull.severity).toBe("critical");
    expect(pull.actor).toBe(account.address);
    expect(pull.labels).toContain("deployer");
    expect(pull.description).toContain("95%");

    const dump = r.moments.find((m) => m.title === "Insider dump")!;
    expect(dump.severity).toBe("critical");
    expect(dump.actor).toBe(account.address);
    expect(dump.description).toContain("(the deployer)");
    const insiderSale = r.moments.find((m) => m.title === "Insider sold")!;
    expect(insiderSale.severity).toBe("warn");
    expect(insiderSale.actor).toBe(privateKeyToAccount(KEYS[0]!).address);
    expect(r.verdict.summary).toMatch(/later, the price was down more than 90%|In the same block/);
    // a cause is listed before the collapse it triggers in the same block
    const kindsInOrder = r.moments.map((m) => m.kind);
    expect(kindsInOrder.indexOf("liquidity_removed")).toBeLessThan(kindsInOrder.indexOf("liquidity_collapse"));
    // moments are chronological
    const blocks = r.moments.map((m) => m.block);
    expect([...blocks].sort((a, b) => a - b)).toEqual(blocks);
  });

  it("labels snipers, insiders and early buyers from transfers", async () => {
    const r = await replayToken(chain, evm.client, rug, { explorer: false });
    const [insider, s1, s2, late] = KEYS.map((k) => privateKeyToAccount(k).address);
    const byAddr = new Map(r.earlyBuyers.map((b) => [b.address, b]));
    expect(byAddr.get(s1!)?.sniper).toBe(true);
    expect(byAddr.get(s1!)?.blocksAfterLaunch).toBe(1);
    expect(byAddr.get(s2!)?.sniper).toBe(true);
    expect(byAddr.get(late!)?.sniper).toBe(false);
    expect(r.earlyBuyers[0]!.address).toBe(s1);
    const ins = new Map(r.insiders.map((i) => [i.address, i.labels]));
    expect(ins.get(account.address)).toEqual(expect.arrayContaining(["deployer", "liquidity-provider"]));
    expect(ins.get(insider!)).toContain("pre-launch-recipient");
    const insiderSell = r.events.find((e) => e.kind === "sell" && e.actor === insider);
    expect(insiderSell?.labels).toContain("pre-launch-recipient");
    expect(insiderSell!.priceImpact!).toBeLessThan(0);
    expect(r.stats.buys).toBe(3);
    expect(r.stats.sells).toBe(2);
    expect(r.stats.uniqueBuyers).toBe(3);
  });

  it("builds frames with exact pool state and holder stats", async () => {
    const r = await replayToken(chain, evm.client, rug, { explorer: false });
    const span = r.window.toBlock - r.window.fromBlock + 1;
    expect(r.frames).toHaveLength(span); // short window → one block per frame
    const launch = r.frames.find((f) => f.toBlock === Number(launchBlock))!;
    // launch: 500,000 RUG vs 10,000 TUSD → 0.02 TUSD per RUG, 20,000 TUSD of value
    expect(launch.pools[0]!.price).toBeCloseTo(0.02, 10);
    expect(launch.pools[0]!.liquidityQuote).toBeCloseTo(20_000, 6);
    expect(launch.liquidityEvents).toBe(1);
    expect(launch.supply).toBe(1_000_000);
    expect(launch.deployerShare).toBeCloseTo(0.45, 6); // 1M − 50k insider − 500k in pool
    expect(r.frames[0]!.holders).toBe(1);
    expect(launch.holders).toBe(2); // deployer + insider; the pool is excluded
    const last = r.frames.at(-1)!;
    expect(last.holders).toBe(4); // deployer, two snipers, late buyer (insider sold out)
    expect(last.pools[0]!.liquidityQuote!).toBeLessThan(launch.pools[0]!.liquidityQuote! * 0.1);
    expect(last.pools[0]!.price!).toBeLessThan(0.02 * 0.1);
    for (const f of r.frames) expect(f.timestamp).toBeTypeOf("number");
  });

  it("marks a healthy launch as no collapse", async () => {
    const r = await replayToken(chain, evm.client, healthy, { explorer: false });
    expect(r.verdict.pattern).toBe("no_collapse");
    expect(r.moments.some((m) => m.severity === "critical")).toBe(false);
  });

  it("shows holder stats as unavailable when the window starts mid-life", async () => {
    const r = await replayToken(chain, evm.client, rug, { explorer: false, fromBlock: launchBlock + 3n, anchor: "latest" });
    expect(r.window.startsAtDeployment).toBe(false);
    expect(r.frames.every((f) => f.holders === null && f.top10Share === null)).toBe(true);
    expect(r.limitations.join(" ")).toMatch(/start at deployment/);
    // pool state is seeded from reserves before the window, so the first frame is absolute, not a delta
    const first = r.frames[0]!.pools[0]!;
    expect(first.liquidityQuote).not.toBeNull();
    expect(first.liquidityQuote!).toBeGreaterThan(20_000); // launch liquidity plus three buys
    expect(r.frames.at(-1)!.pools[0]!.price).not.toBeNull();
    // launch analysis needs the launch: no snipers, seeders or "first buy" in a mid-life window
    expect(r.moments.map((m) => m.kind)).not.toContain("snipers");
    expect(r.moments.map((m) => m.kind)).not.toContain("first_buy");
    expect(r.earlyBuyers.every((b) => !b.sniper)).toBe(true);
    expect(r.stats.launchBlock).toBeNull();
    // the pull is still visible
    expect(r.moments.some((m) => m.kind === "liquidity_removed" && m.severity === "critical")).toBe(true);
  });

  it("shortens the window to the log-request budget and says so", async () => {
    const r = await replayToken(chain, evm.client, rug, { explorer: false, maxLogRequests: 4 });
    expect(r.window.clamped).toBe(true);
    expect(r.window.toBlock - r.window.fromBlock + 1).toBe(2 * chain.logBlockRange);
    expect(r.limitations.join(" ")).toMatch(/shortened/);
  });

  it("replays transfers only when no DEX is configured", async () => {
    const r = await replayToken(evm.chain, evm.client, rug, { explorer: false });
    expect(r.pools).toHaveLength(0);
    expect(r.verdict.pattern).toBe("insufficient_data");
    expect(r.stats.transfers).toBeGreaterThan(5);
  });
});
