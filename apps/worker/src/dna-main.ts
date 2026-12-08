/**
 * Wallet DNA worker: consumes analysis jobs from BullMQ (DNA_JOB_MODE=queue),
 * re-checks watched wallets on an interval, delivers alerts to external
 * channels (webhook, Telegram, email) from the DnaDelivery outbox, and fails
 * abandoned jobs.
 * Runs independently of the RADAR indexer (`pnpm dev:dna-worker`).
 */
import http from "node:http";
import { Worker } from "bullmq";
import { Redis } from "ioredis";
import pino from "pino";
import { prisma } from "@radar/db";
import { checkDueWatches, deliveryStatus, DNA_QUEUE, dnaConfig, failStaleJobs, processDeliveries, runAnalysisJob } from "@radar/dna/server";

const log = pino({ level: process.env.LOG_LEVEL ?? "info" });
const cfg = dnaConfig();
const port = Number(process.env.DNA_WORKER_PORT ?? 8788);
const state = { startedAt: new Date().toISOString(), jobs: 0, failed: 0, watchRuns: 0, alerts: 0, lastWatchRun: null as string | null, queue: false, delivered: 0, deliveryFailures: 0, lastDeliveryRun: null as string | null };

if (cfg.REDIS_URL) {
  const redis = new Redis(cfg.REDIS_URL, { maxRetriesPerRequest: null });
  state.queue = true;
  new Worker(
    DNA_QUEUE,
    async (job) => {
      await runAnalysisJob(job.data.analysisId as string);
      state.jobs++;
    },
    { connection: redis, concurrency: Number(process.env.DNA_WORKER_CONCURRENCY ?? 3) },
  ).on("failed", (job, err) => {
    state.failed++;
    log.warn({ job: job?.id, err: err.message }, "dna job failed");
  });
  log.info({ queue: DNA_QUEUE }, "consuming analysis queue");
} else log.warn("REDIS_URL not set: queue consumer disabled (web app must use DNA_JOB_MODE=inline)");

function loop(name: string, everyMs: number, fn: () => Promise<void>) {
  const run = async () => {
    try {
      await fn();
    } catch (e) {
      log.error({ loop: name, err: (e as Error).message }, "loop failed");
    }
    setTimeout(run, everyMs);
  };
  void run();
}

loop("stale-jobs", 60_000, async () => {
  const r = await failStaleJobs();
  if (r.count) log.warn({ count: r.count }, "failed stale analysis jobs");
});

loop("watches", 60_000, async () => {
  const r = await checkDueWatches(20, (m, x) => log.warn(x, m));
  state.watchRuns++;
  state.alerts += r.alerts;
  state.lastWatchRun = new Date().toISOString();
  if (r.checked) log.info(r, "watch checks complete");
});

log.info(deliveryStatus(), "alert delivery channels");
loop("deliveries", 15_000, async () => {
  const r = await processDeliveries({ limit: 50, concurrency: 5, log: (m, x) => log.warn(x, m) });
  state.delivered += r.sent;
  state.deliveryFailures += r.failed;
  state.lastDeliveryRun = new Date().toISOString();
  if (r.enqueued || r.claimed) log.info(r, "alert deliveries processed");
});

http
  .createServer(async (_req, res) => {
    let db = "ok";
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      db = "down";
    }
    res.writeHead(db === "ok" ? 200 : 503, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: db === "ok", db, ...state }));
  })
  .listen(port, () => log.info({ port }, "dna worker health endpoint"));
