import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import pino from "pino";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@rune/db";
import { genesisRune, hexToBytes, parseBlock, processBlock, type Prevout } from "@rune/protocol";
import { checkIntegrity } from "../src/jobs";
import { runAlerts } from "../src/alerts";
import { RunesIndexer } from "../src/indexer";
import { PgRuneStore } from "../src/store";
import { FakeChain, P2WPKH, resetDb, runestone, txid, type TxSpec } from "./helpers";

if (!process.env.DATABASE_URL?.includes("test")) throw new Error("integration tests must run against a *_test database");

const log = pino({ level: "silent" });
const fixtures = new URL("../../../packages/protocol/test/fixtures/", import.meta.url);
afterAll(() => prisma.$disconnect());

async function snapshot() {
  const q = async (sql: string) => JSON.stringify(await prisma.$queryRawUnsafe(sql), (_k, v) => (typeof v === "bigint" ? v.toString() : v));
  return {
    runes: await q(`SELECT id, mints::text, burned::text, minted::text, holders, "txCount", "lastActivity" FROM "Rune" ORDER BY id`),
    outputs: await q(`SELECT outpoint, "runeId", amount::text, "spentTxid" FROM "RuneOutput" ORDER BY outpoint, "runeId"`),
    holdings: await q(`SELECT owner, "runeId", balance::text, "txCount", "firstHeight", "lastHeight" FROM "Holding" ORDER BY owner, "runeId"`),
    state: await q(`SELECT height, hash, "runeCount" FROM "IndexerState"`),
  };
}

describe("PostgreSQL store with real block 840000", () => {
  beforeEach(() => resetDb(prisma));

  it("persists exactly what the engine computed and stays balanced", async () => {
    const raw = new Uint8Array(gunzipSync(readFileSync(new URL("block-840000.bin.gz", fixtures))));
    const prevJson = JSON.parse(gunzipSync(readFileSync(new URL("prevouts-840000.json.gz", fixtures))).toString()) as Record<string, { spk: string; height: number; funder: string | null }>;
    const prevouts = new Map<string, Prevout>(Object.entries(prevJson).map(([k, v]) => [k, { scriptPubKey: hexToBytes(v.spk), height: v.height, fundingAddress: v.funder }]));
    const store = new PgRuneStore(prisma, async (t, v) => prevouts.get(`${t}:${v}`)!);
    await store.init({ network: "mainnet", mode: "full", startHeight: 840000, source: "fixture", genesis: genesisRune("mainnet") });
    const block = parseBlock(raw);
    const fx = await processBlock(block, 840000, store.context(1));
    await store.apply(fx, { txCount: block.transactions.length, complete: true });

    expect(await prisma.rune.count()).toBe(1 + fx.etched.length);
    const dog = await prisma.rune.findUniqueOrThrow({ where: { id: "840000:3" } });
    expect(dog.spacedName).toBe("DOG•GO•TO•THE•MOON");
    expect(dog.premine.toFixed(0)).toBe("10000000000000000");
    expect(dog.commitFunder).toMatch(/^bc1/);
    const goods = await prisma.rune.findUniqueOrThrow({ where: { id: "1:0" } });
    expect(goods.mints.toFixed(0)).toBe("1196");
    expect(await prisma.runeTx.count({ where: { runeId: "1:0", isMint: true } })).toBe(1196);
    expect(await checkIntegrity(log, prisma)).toBe(0);
    const h = await prisma.providerHealth.findFirstOrThrow({ where: { provider: "integrity:supply" } });
    expect(h.ok).toBe(true);
  });
});

describe("indexer: follow, reorg, rollback", () => {
  beforeEach(() => resetDb(prisma));

  function etch(premine: bigint, extra: bigint[] = []): TxSpec {
    return { inputs: [], outputs: [runestone([2n, 1n, 6n, premine, ...extra]), P2WPKH(1)], nonce: Math.floor(Math.random() * 1e9) };
  }

  it("indexes a chain, then rolls back a reorg to the exact pre-fork state", async () => {
    const chain = new FakeChain(100);
    const e = etch(1000n);
    chain.push([e]); // 100: etch 100:1, premine to 1
    const send: TxSpec = { inputs: [`${txid(e)}:1`], outputs: [runestone([0n, 100n, 1n, 400n, 2n]), P2WPKH(2), P2WPKH(3)] };
    chain.push([send]); // 101: 400 to 3, 600 to 2
    const store = new PgRuneStore(prisma, (t, v) => chain.prevout(t, v));
    // regtest's first rune height is 0, so start at 100 with an explicit start height
    const idx2 = new RunesIndexer(store, chain, { network: "regtest", mode: "window", startHeight: 100, maxBlocksPerTick: 100 }, log);
    await idx2.tick();
    const afterFork = await snapshot();
    expect(await prisma.holding.count({ where: { balance: { gt: 0 } } })).toBe(2);

    // extend the original chain, index it
    const send2: TxSpec = { inputs: [`${txid(send)}:2`], outputs: [P2WPKH(4)] };
    chain.push([send2]); // 102
    chain.push([etch(5n)]); // 103: second rune
    await idx2.tick();
    expect(await prisma.rune.count()).toBe(2);
    expect((await prisma.holding.findUniqueOrThrow({ where: { owner_runeId: { owner: (await prisma.holding.findFirstOrThrow({ where: { balance: 400 } })).owner, runeId: "100:1" } } })).balance.toFixed(0)).toBe("400");

    // reorg: replace 102-103 with a different 102-104
    chain.truncate(102);
    chain.push([], 7);
    chain.push([], 7);
    chain.push([], 7);
    const r = await idx2.tick();
    expect(r.reorg).toBe(101);
    expect(r.height).toBe(104);
    // state at the fork point equals the state we captured at 101 (blocks 102-104 add nothing)
    const after = await snapshot();
    expect(after.runes).toBe(afterFork.runes);
    expect(after.outputs).toBe(afterFork.outputs);
    expect(after.holdings).toBe(afterFork.holdings);
    expect(await checkIntegrity(log, prisma)).toBe(0);
  });

  it("evaluates alerts once per block range and dedupes", async () => {
    const chain = new FakeChain(200);
    chain.push([]);
    const store = new PgRuneStore(prisma, (t, v) => chain.prevout(t, v));
    const idx = new RunesIndexer(store, chain, { network: "regtest", mode: "window", startHeight: 200, maxBlocksPerTick: 100 }, log);
    await idx.tick();
    const user = await prisma.user.create({ data: { email: "a@test.dev", passwordHash: "x" } });
    const r1 = await prisma.alertRule.create({ data: { userId: user.id, name: "etchings", type: "NEW_ETCHING", params: {} } });
    const e = etch(100n);
    // first evaluation pins the cursor at the current height (no retroactive alerts)
    await runAlerts(log);
    chain.push([e]);
    await idx.tick();
    const owner = (await prisma.holding.findFirstOrThrow()).owner;
    const r2 = await prisma.alertRule.create({ data: { userId: user.id, name: "wallet", type: "WALLET_ACTIVITY", target: owner, params: { direction: "any" }, cursorHeight: 200 } });
    const res = await runAlerts(log);
    expect(res.events).toBe(2);
    const events = await prisma.alertEvent.findMany({ include: { deliveries: true } });
    expect(events.map((x) => x.ruleId).sort()).toEqual([r1.id, r2.id].sort());
    expect(events.every((x) => x.deliveries.some((d) => d.channel === "IN_APP" && d.status === "DELIVERED"))).toBe(true);
    expect((events.find((x) => x.ruleId === r2.id)!.payload as { txid: string }).txid).toBe(txid(e));
    // re-running does not duplicate
    expect((await runAlerts(log)).events).toBe(0);
    expect(await prisma.alertEvent.count()).toBe(2);
  });
});
