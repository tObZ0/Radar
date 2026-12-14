/**
 * Embedded ("serverless") worker: the same indexer and jobs as main.ts, run in
 * short bounded bursts from inside the web app instead of a long-running process.
 *
 * Used when no always-on host is available. A burst is started by Vercel Cron
 * and by ordinary site traffic (see apps/web/src/lib/server/indexer.ts); with no
 * traffic, indexing pauses and catches up on the next burst. /status reports the
 * real lag either way, so a paused index is visible, never hidden.
 *
 * Exactly one burst runs at a time: a lease row in WorkerHeartbeat is taken with
 * a conditional upsert, and bursts yield entirely to a dedicated worker
 * (main.ts) whenever one is heartbeating.
 */
import { prisma, type PrismaClient } from "@rune/db";
import { blockSourceFromEnv, marketFromEnv } from "@rune/providers";
import type { Logger } from "pino";
import { deliverPending, runAlerts } from "./alerts";
import { loadConfig } from "./config";
import { RunesIndexer } from "./indexer";
import { checkIntegrity, snapshotHolders, syncMarket } from "./jobs";
import { PgRuneStore } from "./store";

const LEASE = "lease:indexer";
type Job = { lastRun: string | null; lastError: string | null; runs: number };
interface Info {
  mode: "serverless";
  tip: number | null;
  height: number | null;
  lastIndexAt: string | null;
  lastIndexError: string | null;
  lastSnapshotHeight: number;
  jobs: Record<string, Job>;
}

export interface BurstResult {
  ran: boolean;
  reason?: "lease-held" | "dedicated-worker" | "not-due";
  indexed?: number;
  height?: number | null;
  tip?: number | null;
  ms?: number;
}

/** Takes the lease for `seconds`. Returns false if another burst holds it. */
async function takeLease(db: PrismaClient, seconds: number): Promise<boolean> {
  const rows = await db.$queryRaw<{ name: string }[]>`
    INSERT INTO "WorkerHeartbeat" (name, "lastBeat", info, "startedAt")
    VALUES (${LEASE}, now() + make_interval(secs => ${seconds}), '{}'::jsonb, now())
    ON CONFLICT (name) DO UPDATE SET "lastBeat" = EXCLUDED."lastBeat"
    WHERE "WorkerHeartbeat"."lastBeat" < now()
    RETURNING name`;
  return rows.length === 1;
}

async function releaseLease(db: PrismaClient) {
  await db.$executeRaw`UPDATE "WorkerHeartbeat" SET "lastBeat" = now() WHERE name = ${LEASE}`;
}

/**
 * Runs one bounded burst: index toward the tip, then alerts, delivery and any
 * periodic jobs that are due. Never throws; failures are recorded in the
 * heartbeat that /status reads.
 */
export async function runBurst(opts: { budgetMs: number; minGapMs?: number; log: Logger; db?: PrismaClient }): Promise<BurstResult> {
  const { budgetMs, log } = opts;
  const db = opts.db ?? prisma;
  const t0 = Date.now();
  const cfg = loadConfig();

  const hb = await db.workerHeartbeat.findUnique({ where: { name: "worker" } });
  const prev = (hb?.info ?? {}) as Partial<Info>;
  const age = hb ? Date.now() - hb.lastBeat.getTime() : Infinity;
  if (hb && prev.mode !== "serverless" && age < 60_000) return { ran: false, reason: "dedicated-worker" };
  if (age < (opts.minGapMs ?? 0)) return { ran: false, reason: "not-due" };
  if (!(await takeLease(db, Math.ceil(budgetMs / 1000) + 30))) return { ran: false, reason: "lease-held" };

  // Start clean when taking over from a dedicated worker, so its job history is not reported as ours.
  const fresh = prev.mode !== "serverless";
  const info: Info = {
    mode: "serverless",
    tip: prev.tip ?? null,
    height: prev.height ?? null,
    lastIndexAt: prev.lastIndexAt ?? null,
    lastIndexError: prev.lastIndexError ?? null,
    lastSnapshotHeight: prev.lastSnapshotHeight ?? 0,
    jobs: fresh ? {} : (prev.jobs ?? {}),
  };
  const beat = () =>
    db.workerHeartbeat.upsert({
      where: { name: "worker" },
      create: { name: "worker", lastBeat: new Date(), info: info as object },
      update: { lastBeat: new Date(), info: info as object },
    });
  const due = (name: string, everyMs: number) => {
    const last = info.jobs[name]?.lastRun;
    return !last || Date.now() - Date.parse(last) >= everyMs;
  };
  const job = async (name: string, fn: () => Promise<unknown>) => {
    const j = (info.jobs[name] ??= { lastRun: null, lastError: null, runs: 0 });
    try {
      await fn();
      j.lastError = null;
    } catch (e) {
      j.lastError = (e as Error).message;
      log.error({ job: name, err: (e as Error).message }, "job failed");
    } finally {
      j.lastRun = new Date().toISOString();
      j.runs++;
    }
  };

  let indexed = 0;
  try {
    const source = blockSourceFromEnv();
    const store = new PgRuneStore(db, (t, v) => source.prevout(t, v));
    const indexer = new RunesIndexer(
      store,
      source,
      {
        network: cfg.BITCOIN_NETWORK,
        mode: cfg.INDEX_MODE,
        startHeight: cfg.INDEX_START_HEIGHT,
        windowBlocks: cfg.INDEX_WINDOW_BLOCKS,
        // small steps so a burst stays inside the function's time limit
        maxBlocksPerTick: Math.min(cfg.MAX_BLOCKS_PER_TICK, 4),
      },
      log,
    );
    // keep ~40% of the budget for the jobs after indexing
    const indexDeadline = t0 + budgetMs * 0.6;
    await job("index", async () => {
      try {
        let r;
        do {
          r = await indexer.tick();
          indexed += r.indexed;
          info.tip = r.tip;
          info.height = r.height;
          info.lastIndexAt = new Date().toISOString();
          info.lastIndexError = null;
          await beat();
        } while (r.indexed > 0 && r.height < r.tip && Date.now() < indexDeadline);
      } catch (e) {
        info.lastIndexError = (e as Error).message;
        await store.recordError((e as Error).message);
        throw e;
      }
    });

    await job("alerts", () => runAlerts(log, db));
    await job("delivery", () => deliverPending(log, db));
    if (info.height !== null && info.height - info.lastSnapshotHeight >= cfg.SNAPSHOT_EVERY_BLOCKS && Date.now() - t0 < budgetMs * 0.8) {
      await job("snapshot", async () => {
        await snapshotHolders(log, db);
        info.lastSnapshotHeight = info.height!;
      });
    }
    if (due("market", cfg.MARKET_INTERVAL_MS) && Date.now() - t0 < budgetMs * 0.8) {
      await job("market", () => syncMarket(marketFromEnv(), cfg.MARKET_TOP_RUNES, log, db));
    }
    if (due("integrity", 15 * 60_000) && Date.now() - t0 < budgetMs * 0.85) {
      await job("integrity", () => checkIntegrity(log, db, cfg.ORD_URL));
    }
  } finally {
    await beat().catch((e) => log.error({ err: (e as Error).message }, "heartbeat failed"));
    await releaseLease(db).catch(() => {});
  }
  const ms = Date.now() - t0;
  log.info({ indexed, height: info.height, tip: info.tip, ms }, "burst finished");
  return { ran: true, indexed, height: info.height, tip: info.tip, ms };
}
