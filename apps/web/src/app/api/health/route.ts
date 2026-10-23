import { getChains } from "@radar/chains";
import { checkRpcHealth } from "@radar/core";
import { prisma } from "@radar/db";
import { ok, route } from "@/lib/server/api";
import { cached } from "@/lib/server/cache";

export const dynamic = "force-dynamic";

/** GET /api/health — DB, RPC, indexer checkpoints and worker heartbeat. */
export const GET = route({ rpm: 30 }, async () => {
  const dbStarted = Date.now();
  const db = await prisma.$queryRaw`SELECT 1`.then(
    () => ({ ok: true, latencyMs: Date.now() - dbStarted }),
    (e: Error) => ({ ok: false, latencyMs: Date.now() - dbStarted, error: e.message.split("\n")[0] }),
  );
  const rpc = await cached("rpc-health", 30_000, () => Promise.all(getChains().map((c) => checkRpcHealth(c))));
  const [checkpoints, heartbeats, recentHealth] = db.ok
    ? await Promise.all([
        prisma.indexerCheckpoint.findMany(),
        prisma.workerHeartbeat.findMany(),
        prisma.providerHealth.findMany({ orderBy: { checkedAt: "desc" }, take: 50 }),
      ])
    : [[], [], []];
  const worker = heartbeats.find((h) => h.name === "indexer");
  return ok({
    database: db,
    rpc: rpc.map((h) => ({ ...h, slug: getChains().find((c) => c.id === h.chainId)?.slug })),
    explorer: { etherscanKeyConfigured: Boolean(process.env.ETHERSCAN_API_KEY) },
    worker: worker ? { lastBeat: worker.lastBeat, stale: Date.now() - worker.lastBeat.getTime() > 120_000, info: worker.info } : null,
    checkpoints: checkpoints.map((c) => ({ ...c, lastBlock: c.lastBlock.toString() })),
    recentHealth,
  });
});
