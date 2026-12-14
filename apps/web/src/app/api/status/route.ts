import { kickIndexer } from "@/lib/server/indexer";
import { prisma } from "@rune/db";
import { indexTip, latestBtcPrice } from "@rune/intel";
import { route } from "@/lib/server/api";
import { env } from "@/lib/server/env";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Index coverage, freshness, worker and provider health. */
export const GET = route({ rpm: 240 }, async () => {
  kickIndexer();
  const [tip, hb, providers, btc, blocks] = await Promise.all([
    indexTip(),
    prisma.workerHeartbeat.findUnique({ where: { name: "worker" } }),
    prisma.$queryRaw<{ provider: string; ok: boolean; latencyMs: number; detail: string | null; checkedAt: Date }[]>`
      SELECT DISTINCT ON (provider) provider, ok, "latencyMs", detail, "checkedAt" FROM "ProviderHealth" ORDER BY provider, "checkedAt" DESC`,
    latestBtcPrice(),
    prisma.block.count(),
  ]);
  const info = (hb?.info ?? {}) as { tip?: number | null; height?: number | null; lastIndexError?: string | null; jobs?: Record<string, { lastRun: string | null; lastError: string | null; runs: number }> };
  const beatAge = hb ? (Date.now() - hb.lastBeat.getTime()) / 1000 : null;
  const workerOk = beatAge !== null && beatAge < env().WORKER_STALE_SEC;
  const chainTip = info.tip ?? null;
  return {
    now: new Date().toISOString(),
    index: tip
      ? { network: tip.network, mode: tip.mode, startHeight: tip.startHeight, height: tip.height, hash: tip.hash, time: tip.time?.toISOString() ?? null, runeCount: tip.runeCount, source: tip.source, lastError: tip.lastError, blocks }
      : null,
    chainTip,
    lagBlocks: chainTip !== null && tip ? Math.max(0, chainTip - tip.height) : null,
    blockAgeSec: tip?.time ? Math.round((Date.now() - tip.time.getTime()) / 1000) : null,
    worker: hb ? { ok: workerOk, lastBeat: hb.lastBeat.toISOString(), beatAgeSec: Math.round(beatAge!), startedAt: hb.startedAt.toISOString(), lastIndexError: info.lastIndexError ?? null, jobs: info.jobs ?? {} } : null,
    providers: providers.map((p) => ({ ...p, checkedAt: p.checkedAt.toISOString() })),
    btcUsd: btc,
    ai: { configured: Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) },
  };
});
