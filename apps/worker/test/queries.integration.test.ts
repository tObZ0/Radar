/**
 * The read model (and the AI analyst's tools) over the real mainnet block
 * 840000 — the first Runes block — indexed into a *_test database.
 */
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@rune/db";
import { genesisRune, hexToBytes, parseBlock, processBlock, type Prevout } from "@rune/protocol";
import * as q from "@rune/intel";
import { PgRuneStore } from "../src/store";
import { resetDb } from "./helpers";

if (!process.env.DATABASE_URL?.includes("test")) throw new Error("integration tests must run against a *_test database");

const fixtures = new URL("../../../packages/protocol/test/fixtures/", import.meta.url);
const DOG = "840000:3";

beforeAll(async () => {
  await resetDb(prisma);
  const raw = new Uint8Array(gunzipSync(readFileSync(new URL("block-840000.bin.gz", fixtures))));
  const prevJson = JSON.parse(gunzipSync(readFileSync(new URL("prevouts-840000.json.gz", fixtures))).toString()) as Record<string, { spk: string; height: number; funder: string | null }>;
  const prevouts = new Map<string, Prevout>(Object.entries(prevJson).map(([k, v]) => [k, { scriptPubKey: hexToBytes(v.spk), height: v.height, fundingAddress: v.funder }]));
  const store = new PgRuneStore(prisma, async (t, v) => prevouts.get(`${t}:${v}`)!);
  await store.init({ network: "mainnet", mode: "full", startHeight: 840000, source: "fixture", genesis: genesisRune("mainnet") });
  const block = parseBlock(raw);
  await store.apply(await processBlock(block, 840000, store.context(1)), { txCount: block.transactions.length, complete: true });
}, 120_000);
afterAll(() => prisma.$disconnect());

describe("intel queries on block 840000", () => {
  it("resolves runes by id, name and spaced name", async () => {
    expect((await q.resolveRune(DOG)).name).toBe("DOGGOTOTHEMOON");
    expect((await q.resolveRune("DOG•GO•TO•THE•MOON")).id).toBe(DOG);
    expect((await q.resolveRune("DOGGOTOTHEMOON")).id).toBe(DOG);
    await expect(q.resolveRune("999:9")).rejects.toBeInstanceOf(q.NotFound);
    await expect(q.resolveRune("not a rune!")).rejects.toBeInstanceOf(q.BadInput);
  });

  it("reports DOG's supply exactly and holder balances sum to circulating", async () => {
    const d = await q.getRune(DOG);
    expect(d.rune.premine).toBe("10000000000000000");
    expect(d.rune.circulating).toBe("10000000000000000");
    expect(d.rune.divisibility).toBe(5);
    expect(d.rune.mintable).toBe(false);
    const h = await q.runeHolders(DOG, 200);
    const sum = h.items.reduce((s, x) => s + BigInt(x.balance), 0n);
    expect(h.items.length).toBe(h.total);
    expect(sum.toString()).toBe(d.rune.circulating);
    expect(d.concentration.holders).toBe(h.total);
  });

  it("counts UNCOMMON•GOODS mints from the real block", async () => {
    const a = await q.runeActivity("1:0", { kind: "mint", limit: 100 });
    expect(a.items.length).toBe(100);
    expect(a.items.every((i) => i.kind === "mint" && i.minted === "1")).toBe(true);
    // All 1196 mints are in one block: the cursor must page within it.
    const seen = new Set(a.items.map((i) => i.txid));
    let cursor = a.nextBefore;
    while (cursor) {
      const p = await q.runeActivity("1:0", { kind: "mint", limit: 100, before: cursor });
      for (const i of p.items) seen.add(i.txid);
      cursor = p.nextBefore;
    }
    expect(seen.size).toBe(1196);
  });

  it("summarises the block's rune activity for the block ring", async () => {
    const [b] = await q.recentBlocks(5);
    expect(b!.height).toBe(840000);
    // every UNCOMMON•GOODS mint is its own transaction in this block
    expect(b!.mintTxs).toBeGreaterThanOrEqual(1196);
    expect(b!.mintTxs).toBeLessThanOrEqual(b!.runeTxs);
    expect(b!.etchings).toBeGreaterThan(0);
    expect(b!.topRune?.id).toBe("1:0");
    // 1196 mints plus any transaction that spent a fresh UNCOMMON•GOODS output in the same block
    const touching = await prisma.runeTx.count({ where: { runeId: "1:0", height: 840000 } });
    expect(b!.topRune?.txs).toBe(touching);
    expect(touching).toBeGreaterThanOrEqual(1196);
  });

  it("lists, searches and describes transactions", async () => {
    const recent = await q.listRunes({ sort: "recent", limit: 5, offset: 0 });
    expect(recent.total).toBe(690);
    expect(recent.items[0]!.block).toBe(840000);
    const s = await q.search("DOG•GO");
    expect(s.some((r) => r.type === "rune" && r.id === DOG)).toBe(true);
    const dog = await q.getRune(DOG);
    const tx = await q.txDetail(dog.rune.etchingTx);
    expect(tx.runes.find((r) => r.runeId === DOG)!.kind).toBe("etch");
    await expect(q.txDetail("0".repeat(64))).rejects.toBeInstanceOf(q.NotFound);
  });

  it("profiles the top DOG holder with evidence-backed labels", async () => {
    const top = (await q.runeHolders(DOG, 1)).items[0]!;
    const p = await q.walletProfile(top.owner);
    expect(p.positions.some((x) => x.runeId === DOG && x.balance === top.balance)).toBe(true);
    const early = p.classification.labels.find((l) => l.label === "EARLY_BUYER");
    expect(early?.evidence.length).toBeGreaterThan(0);
    // No market quotes were recorded: performance must say so rather than show a number.
    expect(p.performance.available).toBe(false);
    await expect(q.walletProfile("bc1notanaddress")).rejects.toBeInstanceOf(q.BadInput);
  });

  it("builds a flow graph whose minted inflow equals the premine for DOG", async () => {
    const g = await q.flowGraph({ runeId: DOG, hours: 24, minShare: 0, maxEdges: 1000 });
    const minted = g.edges.filter((e) => e.from === "mint").reduce((s, e) => s + BigInt(e.amount), 0n);
    expect(minted).toBe(10_000_000_000_000_000n);
  });

  it("reports market data as unavailable rather than inventing it", async () => {
    const m = await q.movers();
    expect(m.available).toBe(false);
    expect((await q.getRune(DOG)).rune.market).toBeNull();
  });

  it("serves the AI analyst's tools from the same data", async () => {
    const r = await q.executeTool("c1", "get_rune", { rune: "DOG•GO•TO•THE•MOON" }, prisma);
    expect(r.ok).toBe(true);
    expect(r.content).toContain("10000000000000000");
    const bad = await q.executeTool("c2", "get_rune", { rune: "NOPE" }, prisma);
    expect(JSON.parse(bad.content).error).toBe("NOT_FOUND");
  });
});
