import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseUnits, type Address } from "viem";
import { startEvm, account, type LocalEvm } from "./evm";
import { getTokenMetadata, getTokenBalance } from "../src/token";
import { getWalletOverview } from "../src/wallet";
import { analyzeContract } from "../src/risk";
import { getTokenMarket } from "../src/pricing";
import { getLogsChunked, decodeLogs, recentTokenTransfers } from "../src/logs";
import { TOPICS } from "../src/decode";
import { ProviderError } from "../src/errors";

let evm: LocalEvm;
let token: Address;
let usd: Address;
let weth: Address;
let factory: Address;
let pair: Address;
let wethUsdPair: Address;

beforeAll(async () => {
  evm = await startEvm();
  token = await evm.deploy("SimpleToken", ["Radar Test", "RTST", 18, parseUnits("1000000", 18)]);
  usd = await evm.deploy("SimpleToken", ["Test USD", "TUSD", 6, parseUnits("10000000", 6)]);
  weth = await evm.deploy("SimpleToken", ["Wrapped Ether", "WETH", 18, parseUnits("100000", 18)]);
  factory = await evm.deploy("MiniFactory");
  await evm.write(factory, "MiniFactory", "createPair", [token, usd]);
  await evm.write(factory, "MiniFactory", "createPair", [weth, usd]);
  pair = (await evm.client.readContract({ address: factory, abi: [{ type: "function", name: "getPair", stateMutability: "view", inputs: [{ type: "address" }, { type: "address" }], outputs: [{ type: "address" }] }], functionName: "getPair", args: [token, usd] })) as Address;
  wethUsdPair = (await evm.client.readContract({ address: factory, abi: [{ type: "function", name: "getPair", stateMutability: "view", inputs: [{ type: "address" }, { type: "address" }], outputs: [{ type: "address" }] }], functionName: "getPair", args: [weth, usd] })) as Address;
  // token pool: 100,000 RTST vs 50,000 TUSD → $0.50
  const [a0, a1] = token.toLowerCase() < usd.toLowerCase() ? [parseUnits("100000", 18), parseUnits("50000", 6)] : [parseUnits("50000", 6), parseUnits("100000", 18)];
  await evm.write(pair, "MiniPair", "addLiquidity", [a0, a1]);
  // weth pool: 10 WETH vs 30,000 TUSD → $3000
  const [b0, b1] = weth.toLowerCase() < usd.toLowerCase() ? [parseUnits("10", 18), parseUnits("30000", 6)] : [parseUnits("30000", 6), parseUnits("10", 18)];
  await evm.write(wethUsdPair, "MiniPair", "addLiquidity", [b0, b1]);
});
afterAll(async () => evm?.close());

describe("token metadata (real EVM)", () => {
  it("reads ERC-20 fields from contract", async () => {
    const m = await getTokenMetadata(evm.chain, evm.client, token);
    expect(m).toMatchObject({ name: "Radar Test", symbol: "RTST", decimals: 18, totalSupply: parseUnits("1000000", 18).toString() });
  });
  it("throws NOT_A_CONTRACT for EOAs", async () => {
    await expect(getTokenMetadata(evm.chain, evm.client, account.address)).rejects.toMatchObject({ code: "NOT_A_CONTRACT" });
  });
  it("throws NOT_ERC20 for non-token contracts", async () => {
    const e = await getTokenMetadata(evm.chain, evm.client, factory).catch((x) => x);
    expect(e).toBeInstanceOf(ProviderError);
    expect(e.code).toBe("NOT_ERC20");
  });
  it("reads balances", async () => {
    expect(await getTokenBalance(evm.client, token, account.address)).toBe(parseUnits("1000000", 18));
  });
});

describe("wallet overview (real EVM)", () => {
  it("returns native balance, nonce, and EOA flag", async () => {
    const o = await getWalletOverview(evm.chain, evm.client, account.address);
    expect(o.isContract).toBe(false);
    expect(o.nonce).toBeGreaterThan(0);
    expect(o.nativeFormatted).toBeGreaterThan(0);
    expect(o.nativeFormatted).toBeLessThanOrEqual(1_000_000);
  });
  it("flags contracts", async () => {
    expect((await getWalletOverview(evm.chain, evm.client, token)).isContract).toBe(true);
  });
});

describe("DEX pricing (real EVM, v2-compatible pair)", () => {
  it("is unavailable when no DEX configured", async () => {
    const m = await getTokenMarket(evm.chain, evm.client, token, 18);
    expect(m.priceUsd.available).toBe(false);
  });
  it("derives USD price and liquidity from reserves", async () => {
    const chain = {
      ...evm.chain,
      wrappedNative: weth,
      stablecoins: [{ address: usd, symbol: "TUSD", decimals: 6 }],
      dexes: [{ id: "mini", name: "MiniSwap", kind: "uniswap-v2" as const, factory }],
      features: { ...evm.chain.features, dex: true },
    };
    const m = await getTokenMarket(chain, evm.client, token, 18);
    expect(m.priceUsd.available).toBe(true);
    if (m.priceUsd.available) expect(m.priceUsd.value).toBeCloseTo(0.5, 6);
    expect(m.nativeUsd.available && m.nativeUsd.value).toBeCloseTo(3000, 4);
    expect(m.bestPool?.address).toBe(pair);
    expect(m.bestPool?.liquidityUsd).toBeCloseTo(100_000, 2);
    const w = await getTokenMarket(chain, evm.client, weth, 18);
    expect(w.priceUsd.available && w.priceUsd.value).toBeCloseTo(3000, 4);
  });
  it("refuses to price thin pools", async () => {
    const thin = await evm.deploy("SimpleToken", ["Thin", "THN", 18, parseUnits("1000", 18)]);
    await evm.write(factory, "MiniFactory", "createPair", [thin, usd]);
    const p = (await evm.client.readContract({ address: factory, abi: [{ type: "function", name: "getPair", stateMutability: "view", inputs: [{ type: "address" }, { type: "address" }], outputs: [{ type: "address" }] }], functionName: "getPair", args: [thin, usd] })) as Address;
    const [a0, a1] = thin.toLowerCase() < usd.toLowerCase() ? [parseUnits("10", 18), parseUnits("100", 6)] : [parseUnits("100", 6), parseUnits("10", 18)];
    await evm.write(p, "MiniPair", "addLiquidity", [a0, a1]);
    const chain = { ...evm.chain, stablecoins: [{ address: usd, symbol: "TUSD", decimals: 6 }], dexes: [{ id: "mini", name: "MiniSwap", kind: "uniswap-v2" as const, factory }], features: { ...evm.chain.features, dex: true } };
    const m = await getTokenMarket(chain, evm.client, thin, 18);
    expect(m.pools).toHaveLength(1);
    expect(m.priceUsd.available).toBe(false);
  });
});

describe("risk analysis (real EVM)", () => {
  it("finds mint/pause/blacklist/fee capabilities and active owner", async () => {
    const risky = await evm.deploy("RiskyToken");
    const r = await analyzeContract(evm.chain, evm.client, risky);
    const ids = r.findings.map((f) => f.id);
    expect(ids).toEqual(expect.arrayContaining(["cap-mint", "cap-pause", "cap-blacklist", "cap-fees", "owner-active"]));
    expect(r.owner.address).toBe(account.address);
    expect(r.score.value).toBeGreaterThan(0);
    for (const f of r.findings) {
      expect(f.evidence.length).toBeGreaterThan(0);
      expect(f.limitations.length).toBeGreaterThan(0);
    }
  });
  it("detects renounced ownership and downgrades severity", async () => {
    const risky = await evm.deploy("RiskyToken");
    await evm.write(risky, "RiskyToken", "renounceOwnership");
    const r = await analyzeContract(evm.chain, evm.client, risky);
    expect(r.owner.renounced).toBe(true);
    expect(r.findings.find((f) => f.id === "cap-mint")?.severity).toBe("low");
  });
  it("reports clean token without capability findings", async () => {
    const r = await analyzeContract(evm.chain, evm.client, token);
    expect(r.findings.filter((f) => f.id.startsWith("cap-"))).toHaveLength(0);
  });
  it("detects EIP-1967 proxy and scans implementation", async () => {
    const impl = await evm.deploy("RiskyToken");
    const proxy = await evm.deploy("Proxy1967", [impl]);
    const r = await analyzeContract(evm.chain, evm.client, proxy);
    expect(r.proxy.kind).toBe("eip-1967");
    expect(r.proxy.implementation).toBe(impl);
    expect(r.findings.map((f) => f.id)).toEqual(expect.arrayContaining(["proxy-upgradeable", "cap-mint"]));
  });
  it("flags concentration and low liquidity from context", async () => {
    const r = await analyzeContract(evm.chain, evm.client, token, { holderShares: [{ address: account.address, share: 0.9 }], liquidityUsd: 500 });
    expect(r.findings.find((f) => f.id === "holder-concentration")?.severity).toBe("high");
    expect(r.findings.find((f) => f.id === "low-liquidity")?.severity).toBe("high");
  });
  it("handles EOAs", async () => {
    const r = await analyzeContract(evm.chain, evm.client, account.address);
    expect(r.isContract).toBe(false);
  });
});

describe("log scanning (real EVM)", () => {
  it("chunks getLogs and decodes transfers and pool events", async () => {
    const start = await evm.client.getBlockNumber();
    for (let i = 0; i < 7; i++) await evm.write(token, "SimpleToken", "transfer", [`0x${String(i + 1).padStart(40, "0")}`, 1000n]);
    const head = await evm.client.getBlockNumber();
    const logs = await getLogsChunked(evm.client, evm.chain, { address: token, topics: [TOPICS.transfer], fromBlock: start + 1n, toBlock: head });
    expect(logs).toHaveLength(7);
    const decoded = decodeLogs(logs);
    expect(decoded.every((d) => d.event.type === "transfer")).toBe(true);
    const recent = await recentTokenTransfers(evm.client, evm.chain, token, 100);
    expect(recent.events[0]!.blockNumber).toBe(head);

    await evm.write(pair, "MiniPair", "swap0For1", [1000n, 10n, account.address]);
    await evm.write(pair, "MiniPair", "removeLiquidity", [100n, 100n, account.address]);
    const h2 = await evm.client.getBlockNumber();
    const pl = decodeLogs(await getLogsChunked(evm.client, evm.chain, { address: pair, fromBlock: head + 1n, toBlock: h2 }));
    expect(pl.map((p) => p.event.type)).toEqual(["v2_swap", "v2_sync", "v2_burn", "v2_sync"]);
  });
});
