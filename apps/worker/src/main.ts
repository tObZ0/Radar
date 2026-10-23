import http from "node:http";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import pino from "pino";
import { getChains } from "@radar/chains";
import { checkRpcHealth, getClient } from "@radar/core";
import { heartbeat, prisma, recordCheckpointError } from "@radar/db";
import { z } from "zod";
import { ChainIndexer, DEFAULT_INDEXER_OPTIONS } from "./indexer";
import { AlertEvaluator } from "./alerts";
import { attemptWebhook, createDeliveries } from "./delivery";

const env = z
  .object({
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().default("redis://localhost:6379"),
    WORKER_CHAINS: z.string().default("bsc,ethereum,base,arbitrum"),
    WORKER_PORT: z.coerce.number().default(8787),
    INDEX_INTERVAL_MS: z.coerce.number().default(15_000),
    ALERT_INTERVAL_MS: z.coerce.number().default(30_000),
    INITIAL_LOOKBACK_BLOCKS: z.coerce.number().default(DEFAULT_INDEXER_OPTIONS.initialLookback),
    MAX_BLOCKS_PER_TICK: z.coerce.number().default(DEFAULT_INDEXER_OPTIONS.maxBlocksPerTick),
    LOG_LEVEL: z.string().default("info"),
    NATIVE_SCAN_CHAINS: z.string().default(""),
    NATIVE_MIN_USD: z.coerce.number().default(100_000),
  })
  .parse(process.env);

const log = pino({ level: env.LOG_LEVEL });
const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const deliveries = new Queue("radar-deliveries", { connection: redis });

const enabled = new Set(env.WORKER_CHAINS.split(",").map((s) => s.trim()).filter(Boolean));
const chains = getChains().filter((c) => enabled.has(c.slug));
if (!chains.length) {
  log.error({ WORKER_CHAINS: env.WORKER_CHAINS }, "no valid chains configured");
  process.exit(1);
}

const status: Record<string, { lastTick?: string; lastBlock?: string; lastError?: string; lagBlocks?: number; ticks: number }> = {};

async function onFired(eventId: string, userId: string) {
  const { webhookDeliveryId } = await createDeliveries(prisma, eventId, userId);
  if (webhookDeliveryId) {
    await deliveries.add("webhook", { deliveryId: webhookDeliveryId }, { jobId: webhookDeliveryId, attempts: 5, backoff: { type: "exponential", delay: 5_000 }, removeOnComplete: 1000, removeOnFail: 1000 });
  }
}

new Worker(
  "radar-deliveries",
  async (job) => attemptWebhook(prisma, job.data.deliveryId as string, job.attemptsMade + 1 >= (job.opts.attempts ?? 1)),
  { connection: redis, concurrency: 5 },
).on("failed", (job, err) => log.warn({ job: job?.id, err: err.message }, "webhook delivery attempt failed"));

function loop(name: string, intervalMs: number, fn: () => Promise<void>) {
  let stopped = false;
  const run = async () => {
    if (stopped) return;
    const started = Date.now();
    try {
      await fn();
    } catch (e) {
      log.error({ loop: name, err: (e as Error).message.split("\n")[0] }, "loop iteration failed");
    }
    setTimeout(run, Math.max(1_000, intervalMs - (Date.now() - started)));
  };
  void run();
  return () => (stopped = true);
}

for (const chain of chains) {
  const client = getClient(chain, { timeoutMs: 15_000, retryCount: 3 });
  const indexer = new ChainIndexer(prisma, client, chain, log.child({ chain: chain.slug }), {
    ...DEFAULT_INDEXER_OPTIONS,
    initialLookback: env.INITIAL_LOOKBACK_BLOCKS,
    maxBlocksPerTick: Math.min(env.MAX_BLOCKS_PER_TICK, chain.logBlockRange * 4),
    scanNative: env.NATIVE_SCAN_CHAINS.split(",").map((s) => s.trim()).includes(chain.slug),
    nativeMinUsd: env.NATIVE_MIN_USD,
  });
  const evaluator = new AlertEvaluator(prisma, client, chain, log.child({ chain: chain.slug, part: "alerts" }), onFired);
  status[chain.slug] = { ticks: 0 };

  loop(`index:${chain.slug}`, Math.max(env.INDEX_INTERVAL_MS, chain.avgBlockTimeMs), async () => {
    const s = status[chain.slug]!;
    try {
      const r = await indexer.tick();
      s.ticks++;
      s.lastTick = new Date().toISOString();
      s.lastBlock = r.toBlock.toString();
      s.lastError = undefined;
      const head = await client.getBlockNumber({ cacheTime: 0 });
      s.lagBlocks = Number(head - r.toBlock);
      if (r.poolsCreated || r.poolEvents || r.transfers || r.reorg) log.info({ chain: chain.slug, ...r, fromBlock: r.fromBlock.toString(), toBlock: r.toBlock.toString(), reorg: r.reorg && { detectedAt: r.reorg.detectedAt.toString(), rolledBackTo: r.reorg.rolledBackTo.toString() } }, "indexed");
    } catch (e) {
      s.lastError = (e as Error).message.split("\n")[0];
      await recordCheckpointError(prisma, chain.id, "main", s.lastError!).catch(() => {});
      throw e;
    }
  });

  loop(`alerts:${chain.slug}`, env.ALERT_INTERVAL_MS, async () => {
    const r = await evaluator.evaluateAll();
    if (r.fired || r.errors) log.info({ chain: chain.slug, ...r }, "alerts evaluated");
  });

  loop(`health:${chain.slug}`, 60_000, async () => {
    const h = await checkRpcHealth(chain);
    await prisma.providerHealth.create({ data: { provider: "rpc", chainId: chain.id, ok: h.ok, latencyMs: h.latencyMs, detail: h.error ?? `block ${h.blockNumber}` } });
  });
}

loop("heartbeat", 15_000, async () => {
  await heartbeat(prisma, "indexer", { chains: status, pid: process.pid });
  await prisma.providerHealth.deleteMany({ where: { checkedAt: { lt: new Date(Date.now() - 7 * 86400_000) } } });
});

http
  .createServer((req, res) => {
    if (req.url === "/health") {
      const stale = Object.values(status).some((s) => !s.lastTick || Date.now() - Date.parse(s.lastTick) > 5 * 60_000);
      res.writeHead(stale ? 503 : 200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: !stale, chains: status }));
      return;
    }
    res.writeHead(404).end();
  })
  .listen(env.WORKER_PORT, () => log.info({ port: env.WORKER_PORT, chains: chains.map((c) => c.slug) }, "RADAR worker started"));

const shutdown = async () => {
  log.info("shutting down");
  await deliveries.close();
  await prisma.$disconnect();
  redis.disconnect();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
