import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseUnits, type Address } from "viem";
import pino from "pino";
import { prisma } from "@radar/db";
import { startEvm, account, type LocalEvm } from "../../../packages/core/test/evm";
import { ChainIndexer, DEFAULT_INDEXER_OPTIONS } from "../src/indexer";
import { AlertEvaluator } from "../src/alerts";
import { attemptWebhook, createDeliveries } from "../src/delivery";

const log = pino({ level: "silent" });
const getPairAbi = [{ type: "function", name: "getPair", stateMutability: "view", inputs: [{ type: "address" }, { type: "address" }], outputs: [{ type: "address" }] }] as const;

let evm: LocalEvm;
let usd: Address, tok: Address, factory: Address, pair: Address, owned: Address;
let userId: string;
const CHAIN = 31337;
const WATCHED = "0x00000000000000000000000000000000000000AA" as Address;

async function clean() {
  await prisma.alertRule.deleteMany({ where: { chainId: CHAIN } });
  await prisma.user.deleteMany({ where: { wallets: { some: { address: "0xtestuser-worker" } } } });
  for (const m of ["poolEvent", "tokenTransfer", "transaction", "indexedBlock", "indexerCheckpoint", "token", "contractDeployment"] as const) await (prisma[m] as unknown as { deleteMany: (a: object) => Promise<unknown> }).deleteMany({ where: { chainId: CHAIN } });
  await prisma.pool.deleteMany({ where: { chainId: CHAIN } });
}

const indexer = () =>
  new ChainIndexer(prisma, evm.client, evm.chain, log, { ...DEFAULT_INDEXER_OPTIONS, initialLookback: 1000, reorgDepth: 64 });

beforeAll(async () => {
  await clean();
  evm = await startEvm();
  usd = await evm.deploy("SimpleToken", ["Test USD", "TUSD", 6, parseUnits("10000000", 6)]);
  tok = await evm.deploy("SimpleToken", ["Radar Test", "RTST", 18, parseUnits("1000000", 18)]);
  factory = await evm.deploy("MiniFactory");
  owned = await evm.deploy("RiskyToken");
  Object.assign(evm.chain, {
    stablecoins: [{ address: usd, symbol: "TUSD", decimals: 6 }],
    dexes: [{ id: "mini", name: "MiniSwap", kind: "uniswap-v2", factory }],
    features: { ...evm.chain.features, dex: true },
    logBlockRange: 3,
  });
  const u = await prisma.user.create({ data: { wallets: { create: { address: "0xtestuser-worker" } } } });
  userId = u.id;
});
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
  await evm?.close();
});

describe("indexer (local EVM + PostgreSQL)", () => {
  it("discovers pools from factory events and stores token metadata", async () => {
    await evm.write(factory, "MiniFactory", "createPair", [tok, usd]);
    pair = (await evm.client.readContract({ address: factory, abi: getPairAbi, functionName: "getPair", args: [tok, usd] })) as Address;
    const r = await indexer().tick();
    expect(r.poolsCreated).toBe(1);
    const pool = await prisma.pool.findUniqueOrThrow({ where: { chainId_address: { chainId: CHAIN, address: pair.toLowerCase() } } });
    expect(pool.createdTx).toMatch(/^0x/);
    const t = await prisma.token.findUnique({ where: { chainId_address: { chainId: CHAIN, address: tok.toLowerCase() } } });
    expect(t?.symbol).toBe("RTST");
  });

  it("ingests swaps/mints/burns with USD value from the stable leg", async () => {
    const usdIs0 = usd.toLowerCase() < tok.toLowerCase();
    const [a0, a1] = usdIs0 ? [parseUnits("50000", 6), parseUnits("100000", 18)] : [parseUnits("100000", 18), parseUnits("50000", 6)];
    await evm.write(pair, "MiniPair", "addLiquidity", [a0, a1]);
    await evm.write(pair, "MiniPair", "swap0For1", [usdIs0 ? parseUnits("2500", 6) : parseUnits("1000", 18), usdIs0 ? parseUnits("1000", 18) : parseUnits("400", 6), account.address]);
    await evm.write(pair, "MiniPair", "removeLiquidity", [usdIs0 ? parseUnits("1000", 6) : parseUnits("2000", 18), usdIs0 ? parseUnits("2000", 18) : parseUnits("1000", 6), account.address]);
    const r = await indexer().tick();
    expect(r.poolEvents).toBe(3);
    const evs = await prisma.poolEvent.findMany({ where: { chainId: CHAIN }, orderBy: { blockNumber: "asc" } });
    expect(evs.map((e) => e.type)).toEqual(["MINT", "SWAP", "BURN"]);
    expect(evs[0]!.amountUsd).toBeCloseTo(50_000, 2);
    expect(evs[1]!.amountUsd).toBeCloseTo(usdIs0 ? 2500 : 400, 2);
    expect(evs[2]!.amountUsd).toBeCloseTo(1000, 2);
    expect(Number(evs[2]!.amount0.toFixed())).toBeLessThan(0);
    const pool = await prisma.pool.findFirstOrThrow({ where: { chainId: CHAIN } });
    expect(pool.reserve0).not.toBeNull();
  });

  it("resumes from checkpoint after restart and never duplicates", async () => {
    const before = await prisma.poolEvent.count({ where: { chainId: CHAIN } });
    const cp = await prisma.indexerCheckpoint.findUniqueOrThrow({ where: { chainId_stream: { chainId: CHAIN, stream: "main" } } });
    const fresh = indexer(); // simulates process restart
    const r = await fresh.tick();
    expect(r.skipped).toBe("up-to-date");
    // Force a replay of the already-indexed range: inserts must be no-ops.
    await prisma.indexerCheckpoint.update({ where: { chainId_stream: { chainId: CHAIN, stream: "main" } }, data: { lastBlock: 0n, lastHash: null } });
    const replay = await indexer().tick();
    expect(replay.poolEvents).toBe(0);
    expect(await prisma.poolEvent.count({ where: { chainId: CHAIN } })).toBe(before);
    expect((await prisma.indexerCheckpoint.findUniqueOrThrow({ where: { chainId_stream: { chainId: CHAIN, stream: "main" } } })).lastBlock).toBe(cp.lastBlock);
  });

  it("detects a reorg, rolls back orphaned events, and re-indexes the new branch", async () => {
    const snap = await evm.snapshot();
    const usdIs0 = usd.toLowerCase() < tok.toLowerCase();
    await evm.write(pair, "MiniPair", "swap0For1", [usdIs0 ? parseUnits("10", 6) : parseUnits("10", 18), 1n, account.address]);
    await indexer().tick();
    const withOrphan = await prisma.poolEvent.count({ where: { chainId: CHAIN } });
    await evm.revert(snap);
    await evm.mine(3); // competing branch with different hashes
    const r = await indexer().tick();
    expect(r.reorg).toBeDefined();
    expect(await prisma.poolEvent.count({ where: { chainId: CHAIN } })).toBe(withOrphan - 1);
    const after = await indexer().tick();
    expect(after.reorg).toBeUndefined();
  });
});

describe("alerts (evaluation, dedupe, delivery)", () => {
  it("fires WALLET_TRANSFER and LARGE_SWAP once per event with in-app delivery", async () => {
    const fired: string[] = [];
    const evaluator = new AlertEvaluator(prisma, evm.client, evm.chain, log, async (id, uid) => {
      fired.push(id);
      await createDeliveries(prisma, id, uid);
    });
    await prisma.alertRule.create({ data: { userId, name: "watched wallet", type: "WALLET_TRANSFER", chainId: CHAIN, target: WATCHED.toLowerCase(), params: { direction: "in" }, cooldownSec: 0 } });
    await prisma.alertRule.create({ data: { userId, name: "big swaps", type: "LARGE_SWAP", chainId: CHAIN, target: tok.toLowerCase(), params: { minUsd: 100 }, cooldownSec: 0 } });
    await indexer().tick();
    await evaluator.evaluateAll(); // baseline
    await evm.write(tok, "SimpleToken", "transfer", [WATCHED, parseUnits("5", 18)]);
    const usdIs0 = usd.toLowerCase() < tok.toLowerCase();
    await evm.write(pair, "MiniPair", "swap0For1", [usdIs0 ? parseUnits("700", 6) : parseUnits("100", 18), 1n, account.address]);
    await indexer().tick();
    const r1 = await evaluator.evaluateAll();
    expect(r1.errors).toBe(0);
    expect(r1.fired).toBe(usdIs0 ? 2 : 1);
    const r2 = await evaluator.evaluateAll();
    expect(r2.fired).toBe(0);
    const d = await prisma.notificationDelivery.findMany({ where: { userId } });
    expect(d.length).toBe(fired.length);
    expect(d.every((x) => x.channel === "IN_APP" && x.status === "DELIVERED")).toBe(true);
    const ev = await prisma.alertEvent.findFirstOrThrow({ where: { rule: { type: "WALLET_TRANSFER", chainId: CHAIN } } });
    expect(ev.title).toContain("received 5 RTST");
  });

  it("fires OWNERSHIP_CHANGE from live logs", async () => {
    const rule = await prisma.alertRule.create({ data: { userId, name: "owner", type: "OWNERSHIP_CHANGE", chainId: CHAIN, target: owned.toLowerCase(), cooldownSec: 0 } });
    const evaluator = new AlertEvaluator(prisma, evm.client, evm.chain, log);
    await evaluator.evaluate(rule, null);
    await evm.write(owned, "RiskyToken", "renounceOwnership");
    const n = await evaluator.evaluate((await prisma.alertRule.findUniqueOrThrow({ where: { id: rule.id } })), null);
    expect(n).toBe(1);
  });

  it("respects cooldown", async () => {
    const rule = await prisma.alertRule.create({ data: { userId, name: "cool", type: "WALLET_TRANSFER", chainId: CHAIN, target: WATCHED.toLowerCase(), cooldownSec: 3600, lastTriggeredAt: new Date() } });
    const evaluator = new AlertEvaluator(prisma, evm.client, evm.chain, log);
    await evaluator.evaluate(rule, null);
    await evm.write(tok, "SimpleToken", "transfer", [WATCHED, 1n]);
    await indexer().tick();
    const cp = await prisma.indexerCheckpoint.findUniqueOrThrow({ where: { chainId_stream: { chainId: CHAIN, stream: "main" } } });
    expect(await evaluator.evaluate(await prisma.alertRule.findUniqueOrThrow({ where: { id: rule.id } }), cp.lastBlock)).toBe(0);
  });

  it("marks webhooks DELIVERED only on 2xx and FAILED after final attempt", async () => {
    let status = 500;
    const received: unknown[] = [];
    const server = http.createServer((req, res) => {
      let b = "";
      req.on("data", (c) => (b += c));
      req.on("end", () => {
        received.push(JSON.parse(b));
        res.writeHead(status).end();
      });
    });
    await new Promise<void>((r) => server.listen(0, r));
    const port = (server.address() as { port: number }).port;
    await prisma.user.update({ where: { id: userId }, data: { preferences: { webhookUrl: "https://hooks.example/radar" } } });
    const ev = await prisma.alertEvent.findFirstOrThrow({ where: { rule: { userId } } });
    const { webhookDeliveryId } = await createDeliveries(prisma, ev.id, userId);
    expect(webhookDeliveryId).toBeDefined();
    // route the https URL to the local test server
    const localFetch: typeof fetch = (_u, init) => fetch(`http://127.0.0.1:${port}/`, init);
    await expect(attemptWebhook(prisma, webhookDeliveryId!, false, localFetch)).rejects.toThrow("HTTP 500");
    expect((await prisma.notificationDelivery.findUniqueOrThrow({ where: { id: webhookDeliveryId! } })).status).toBe("PENDING");
    status = 200;
    await attemptWebhook(prisma, webhookDeliveryId!, false, localFetch);
    const ok = await prisma.notificationDelivery.findUniqueOrThrow({ where: { id: webhookDeliveryId! } });
    expect(ok.status).toBe("DELIVERED");
    expect(ok.attempts).toBe(2);
    expect(received).toHaveLength(2);

    const ev2 = await prisma.alertEvent.findFirstOrThrow({ where: { rule: { userId }, id: { not: ev.id } } });
    const { webhookDeliveryId: d2 } = await createDeliveries(prisma, ev2.id, userId);
    status = 503;
    await expect(attemptWebhook(prisma, d2!, true, localFetch)).rejects.toThrow();
    expect((await prisma.notificationDelivery.findUniqueOrThrow({ where: { id: d2! } })).status).toBe("FAILED");
    server.close();
  });

  it("scans native transfers to watched wallets when enabled", async () => {
    await evm.wallet.sendTransaction({ account, chain: null, to: WATCHED, value: 10n ** 18n });
    const ix = new ChainIndexer(prisma, evm.client, evm.chain, log, { ...DEFAULT_INDEXER_OPTIONS, scanNative: true });
    const r = await ix.tick();
    expect(r.nativeTransfers).toBe(1);
    const tx = await prisma.transaction.findFirstOrThrow({ where: { chainId: CHAIN, to: WATCHED.toLowerCase() } });
    expect(tx.value.toFixed()).toBe((10n ** 18n).toString());
  });
});
