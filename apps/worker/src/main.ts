/**
 * Rune Intelligence worker: a single long-running process that
 *   - indexes Runes from Bitcoin blocks (reorg-safe, resumable from the DB checkpoint)
 *   - syncs BTC price and rune market data
 *   - takes holder-distribution snapshots
 *   - evaluates alert rules and delivers notifications (durable retry queue in PostgreSQL)
 *   - verifies data integrity (supply conservation, optional ord cross-check)
 *   - serves /health for the platform and the web app's status page
 */
import { createServer } from "node:http";
import pino from "pino";
import { prisma } from "@rune/db";
import { blockSourceFromEnv, marketFromEnv } from "@rune/providers";
import { deliverPending, runAlerts } from "./alerts";
import { loadConfig } from "./config";
import { RunesIndexer } from "./indexer";
import { checkIntegrity, snapshotHolders, syncMarket } from "./jobs";
import { PgRuneStore } from "./store";

const cfg = loadConfig();
const log = pino({ level: cfg.LOG_LEVEL, base: { svc: "rune-worker" } });
const source = blockSourceFromEnv();
const market = marketFromEnv();
const store = new PgRuneStore(prisma, (t, v) => source.prevout(t, v));
const indexer = new RunesIndexer(
  store,
  source,
  { network: cfg.BITCOIN_NETWORK, mode: cfg.INDEX_MODE, startHeight: cfg.INDEX_START_HEIGHT, windowBlocks: cfg.INDEX_WINDOW_BLOCKS, maxBlocksPerTick: cfg.MAX_BLOCKS_PER_TICK },
  log,
);

const status = {
  startedAt: new Date().toISOString(),
  tip: null as number | null,
  height: null as number | null,
  lastIndexAt: null as string | null,
  lastIndexError: null as string | null,
  jobs: {} as Record<string, { lastRun: string | null; lastError: string | null; runs: number }>,
};

let stopping = false;
const timers: NodeJS.Timeout[] = [];

/** Runs `fn` every `ms`, never overlapping itself; errors are logged and recorded, never fatal. */
function loop(name: string, ms: number, fn: () => Promise<unknown>) {
  status.jobs[name] = { lastRun: null, lastError: null, runs: 0 };
  let running = false;
  const tick = async () => {
    if (running || stopping) return;
    running = true;
    try {
      await fn();
      status.jobs[name]!.lastError = null;
    } catch (e) {
      status.jobs[name]!.lastError = (e as Error).message;
      log.error({ job: name, err: (e as Error).message, stack: (e as Error).stack }, "job failed");
    } finally {
      status.jobs[name]!.lastRun = new Date().toISOString();
      status.jobs[name]!.runs++;
      running = false;
    }
  };
  void tick();
  timers.push(setInterval(tick, ms));
}

let lastSnapshotHeight = 0;

loop("index", cfg.INDEX_INTERVAL_MS, async () => {
  try {
    // keep going while catching up, so a backlog drains without waiting for the interval
    let r;
    do {
      r = await indexer.tick();
      status.tip = r.tip;
      status.height = r.height;
      status.lastIndexAt = new Date().toISOString();
      status.lastIndexError = null;
      if (r.indexed > 0) {
        await runAlerts(log);
        if (r.height - lastSnapshotHeight >= cfg.SNAPSHOT_EVERY_BLOCKS) {
          await snapshotHolders(log);
          lastSnapshotHeight = r.height;
        }
      }
    } while (!stopping && r.indexed > 0 && r.height < r.tip);
  } catch (e) {
    status.lastIndexError = (e as Error).message;
    await store.recordError((e as Error).message);
    throw e;
  }
});
loop("alerts", cfg.ALERT_INTERVAL_MS, () => runAlerts(log));
loop("delivery", 10_000, () => deliverPending(log));
loop("market", cfg.MARKET_INTERVAL_MS, () => syncMarket(market, cfg.MARKET_TOP_RUNES, log));
loop("integrity", 15 * 60_000, () => checkIntegrity(log, prisma, cfg.ORD_URL));
loop("heartbeat", 15_000, () =>
  prisma.workerHeartbeat.upsert({
    where: { name: "worker" },
    create: { name: "worker", lastBeat: new Date(), info: status },
    update: { lastBeat: new Date(), info: status },
  }),
);

const server = createServer((req, res) => {
  if (req.url === "/health") {
    const lag = status.tip !== null && status.height !== null ? status.tip - status.height : null;
    const healthy = status.lastIndexError === null && (lag === null || lag < 12);
    res.writeHead(healthy ? 200 : 503, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: healthy, lag, source: source.name, market: market.name, ...status }));
    return;
  }
  res.writeHead(404).end();
});
server.listen(cfg.WORKER_PORT, () => log.info({ port: cfg.WORKER_PORT, source: source.name, market: market.name }, "worker started"));

async function shutdown(sig: string) {
  if (stopping) return;
  stopping = true;
  log.info({ sig }, "shutting down");
  timers.forEach(clearInterval);
  server.close();
  // let an in-flight block transaction finish; Prisma waits on $disconnect
  await new Promise((r) => setTimeout(r, 1500));
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
