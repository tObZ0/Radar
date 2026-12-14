/**
 * The embedded (serverless) worker's coordination: one burst at a time, and
 * bursts yield to a dedicated worker. No chain access is needed for these
 * paths: each returns before a block source is touched.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import pino from "pino";
import { prisma } from "@rune/db";
import { runBurst } from "../src/serverless";

if (!process.env.DATABASE_URL?.includes("test")) throw new Error("integration tests must run against a *_test database");
const log = pino({ level: "silent" });

beforeEach(async () => {
  await prisma.workerHeartbeat.deleteMany({ where: { name: { in: ["worker", "lease:indexer"] } } });
});
afterAll(async () => {
  await prisma.workerHeartbeat.deleteMany({ where: { name: { in: ["worker", "lease:indexer"] } } });
  await prisma.$disconnect();
});

describe("embedded worker bursts", () => {
  it("stand down while a dedicated worker is heartbeating", async () => {
    await prisma.workerHeartbeat.create({ data: { name: "worker", lastBeat: new Date(), info: { tip: 1, height: 1 } } });
    expect(await runBurst({ budgetMs: 1000, log })).toEqual({ ran: false, reason: "dedicated-worker" });
  });

  it("do not start while another burst holds the lease", async () => {
    await prisma.workerHeartbeat.create({ data: { name: "lease:indexer", lastBeat: new Date(Date.now() + 60_000) } });
    expect(await runBurst({ budgetMs: 1000, log })).toEqual({ ran: false, reason: "lease-held" });
  });

  it("respect the minimum gap since the last burst", async () => {
    await prisma.workerHeartbeat.create({ data: { name: "worker", lastBeat: new Date(), info: { mode: "serverless" } } });
    expect(await runBurst({ budgetMs: 1000, minGapMs: 45_000, log })).toEqual({ ran: false, reason: "not-due" });
  });

  it("take an expired lease, and only one of two concurrent bursts gets it", async () => {
    await prisma.workerHeartbeat.create({ data: { name: "lease:indexer", lastBeat: new Date(Date.now() - 1000) } });
    const take = () => prisma.$queryRaw<{ name: string }[]>`
      INSERT INTO "WorkerHeartbeat" (name, "lastBeat", info, "startedAt") VALUES ('lease:indexer', now() + interval '60 seconds', '{}'::jsonb, now())
      ON CONFLICT (name) DO UPDATE SET "lastBeat" = EXCLUDED."lastBeat" WHERE "WorkerHeartbeat"."lastBeat" < now() RETURNING name`;
    const [a, b] = await Promise.all([take(), take()]);
    expect(a.length + b.length).toBe(1);
  });
});
