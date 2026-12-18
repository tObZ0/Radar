/**
 * Integration tests against a real PostgreSQL database. Set SCRIBE_TEST_DATABASE_URL to a
 * disposable database with migrations applied (`prisma migrate deploy`); skipped otherwise.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "../generated/client/index.js";
import { ingestBlock, rollbackFrom, enqueueJob, claimJobs, failJob, completeJob } from "../src/index";
import { parseTx, analyzeBlock } from "../../scribe-core/src/index";

const url = process.env.SCRIBE_TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("database integration", () => {
  const db = new PrismaClient({ datasourceUrl: url });
  const H = 840000;
  const hex = readFileSync(join(__dirname, "../../scribe-core/test/fixtures/dog-etching.hex"), "utf8").trim();
  const tx = parseTx(hex);
  // Synthetic one-transaction block: the DOG etching at index 3 of 840000 would be 840000:3; here it is index 0.
  const intel = analyzeBlock({ header: { hash: "f".repeat(64), version: 0, prevHash: "e".repeat(64), merkleRoot: "", time: 1713571767, bits: 0x17034219, nonce: 0 }, txs: [tx], size: tx.size, weight: tx.weight }, H);

  const wipe = async () => {
    await db.$executeRawUnsafe(`TRUNCATE "RuneEvent", "RuneBlockStat", "Rune", "Inscription", "NotableTx", "Block", "Job" RESTART IDENTITY CASCADE`);
  };
  beforeAll(wipe);
  afterAll(async () => {
    await wipe();
    await db.$disconnect();
  });

  it("ingests a block idempotently with exact rune amounts", async () => {
    const extras = { totalFeesSats: null, medianFeeRate: null, pool: null };
    const a = await ingestBlock(db, intel, extras, "test");
    const b = await ingestBlock(db, intel, extras, "test");
    expect(a.newRunes).toBe(1);
    expect(b.newRunes).toBe(0);
    expect(await db.block.count()).toBe(1);
    expect(await db.runeEvent.count()).toBe(intel.runeEvents.length);
    const rune = await db.rune.findUniqueOrThrow({ where: { id: `${H}:0` } });
    expect(rune.spacedName).toBe("DOG•GO•TO•THE•MOON");
    expect(rune.premine.toFixed()).toBe("10000000000000000"); // 1e16 base units, exact
    expect(rune.divisibility).toBe(5);
  });

  it("rolls back a block and everything first seen in it", async () => {
    await rollbackFrom(db, H);
    expect(await db.block.count()).toBe(0);
    expect(await db.runeEvent.count()).toBe(0);
    expect(await db.rune.count()).toBe(0);
  });

  it("deduplicates, claims exactly once, and backs off on failure", async () => {
    const j1 = await enqueueJob(db, "test_job", { n: 1 }, { dedupeKey: "test:1", maxAttempts: 2 });
    const j2 = await enqueueJob(db, "test_job", { n: 1 }, { dedupeKey: "test:1" });
    expect(j1).not.toBeNull();
    expect(j2).toBeNull();
    const [c1, c2] = await Promise.all([claimJobs(db, "w1", 5), claimJobs(db, "w2", 5)]);
    expect(c1.length + c2.length).toBe(1); // SKIP LOCKED: only one worker gets it
    const job = (c1[0] ?? c2[0])!;
    expect(job.attempts).toBe(1);
    await failJob(db, job, "boom");
    const after = await db.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(after.status).toBe("PENDING");
    expect(after.runAfter.getTime()).toBeGreaterThan(Date.now());
    await db.job.update({ where: { id: job.id }, data: { runAfter: new Date(0) } });
    const [again] = await claimJobs(db, "w1", 5);
    await failJob(db, again!, "boom again");
    expect((await db.job.findUniqueOrThrow({ where: { id: job.id } })).status).toBe("FAILED");
    const j3 = await enqueueJob(db, "test_job", {}, { dedupeKey: "test:3" });
    const [c3] = await claimJobs(db, "w1", 5);
    await completeJob(db, c3!.id, { ok: true });
    expect((await db.job.findUniqueOrThrow({ where: { id: j3!.id } })).status).toBe("DONE");
  });
});
