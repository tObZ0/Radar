import { detectFeeSpike } from "@scribe/core";
import { agentState } from "@scribe/db";
import { detectorConfig, type Ctx } from "./context";
import { storeEvent } from "./follower";

/** Snapshot fees, mempool, difficulty and hashrate. Each part is optional; failures leave nulls. */
export async function snapshotNetwork(ctx: Ctx) {
  const src = ctx.esplora;
  const [tip, fees, mempool, adj, hr] = await Promise.allSettled([src.tipHeight(), src.fees(), src.mempool(), src.difficultyAdjustment(), src.hashrate()]);
  const v = <T>(r: PromiseSettledResult<T>) => (r.status === "fulfilled" ? r.value : null);
  const f = v(fees);
  const m = v(mempool);
  const a = v(adj);
  const h = v(hr);
  if (!f && !m) throw new Error("network snapshot failed: fees and mempool unavailable");
  await ctx.db.networkSnapshot.create({
    data: {
      tipHeight: v(tip),
      fastestFee: f?.fastest,
      halfHourFee: f?.halfHour,
      hourFee: f?.hour,
      economyFee: f?.economy,
      minimumFee: f?.minimum,
      mempoolCount: m?.count,
      mempoolVsize: m ? BigInt(m.vsize) : null,
      mempoolFeeSats: m?.totalFeeSats != null ? BigInt(m.totalFeeSats) : null,
      hashrate: h?.currentHashrate,
      difficulty: h?.currentDifficulty,
      retargetPct: a?.difficultyChange,
      retargetEta: a ? new Date(a.estimatedRetargetDate) : null,
      retargetHeight: a?.nextRetargetHeight,
      source: src.name,
    },
  });

  if (f) {
    const since = new Date(Date.now() - 24 * 3600_000);
    const rows = await ctx.db.networkSnapshot.findMany({ where: { takenAt: { gte: since }, fastestFee: { not: null } }, select: { fastestFee: true }, orderBy: { takenAt: "asc" } });
    const vals = rows.map((r) => r.fastestFee!).sort((x, y) => x - y);
    const median = vals.length >= 30 ? vals[Math.floor(vals.length / 2)]! : null; // ≥ 30 snapshots before judging
    const st = await agentState(ctx.db);
    const ev = detectFeeSpike(f.fastest, median, new Date(), detectorConfig(st.detectorConfig));
    if (ev) await storeEvent(ctx, ev, st.observationMinScore);
  }
  // retention: 30 days of snapshots
  await ctx.db.networkSnapshot.deleteMany({ where: { takenAt: { lt: new Date(Date.now() - 30 * 86400_000) } } });
}
