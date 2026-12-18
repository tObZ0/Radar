import { firstIndexer } from "@scribe/core";
import { claimJobs, completeJob, failJob, type Job } from "@scribe/db";
import type { Ctx } from "./context";
import { processHeight, resolveRune } from "./follower";
import { syncTreasury } from "./treasury";

type Handler = (ctx: Ctx, payload: Record<string, unknown>) => Promise<Record<string, unknown> | void>;

const RUNE_COMMIT_CONFIRMATIONS = 6;

export const handlers: Record<string, Handler> = {
  /** Backfill metadata for a rune etched before Scribe started watching. */
  resolve_rune: async (ctx, p) => {
    return { status: await resolveRune(ctx, String(p.runeId), true) };
  },

  /**
   * Etching validity: the commitment input must spend a taproot output confirmed at least
   * 6 blocks before the reveal (Runes spec). Checked against the chain source.
   */
  verify_commitment: async (ctx, p) => {
    const tx = await ctx.chain.tx(String(p.txid));
    const input = tx.vin[Number(p.input)];
    if (!input) throw new Error("commitment input missing");
    const prev = await ctx.chain.tx(input.txid);
    const prevOut = prev.vout[input.vout];
    let status: string;
    if (!prevOut || (prevOut.type !== "v1_p2tr" && prevOut.type !== "p2tr")) status = prevOut ? "failed:not_taproot" : "failed:prevout_missing";
    else if (!prev.status.confirmed || prev.status.blockHeight === null) status = "failed:commit_unconfirmed";
    else if (Number(p.height) - prev.status.blockHeight + 1 < RUNE_COMMIT_CONFIRMATIONS) status = `failed:only_${Number(p.height) - prev.status.blockHeight + 1}_confirmations`;
    else status = "verified";
    await ctx.db.rune.updateMany({ where: { id: String(p.runeId) }, data: { commitmentStatus: status } });
    return { status };
  },

  reindex_block: async (ctx, p) => {
    await processHeight(ctx, Number(p.height));
  },

  sync_treasury: async (ctx) => {
    await syncTreasury(ctx);
  },

  /** Inscription numbers only exist in a full index; fetch from a configured indexer. */
  enrich_inscription: async (ctx, p) => {
    const r = await firstIndexer(ctx.indexers, (i) => i.inscription(String(p.id)));
    if (!r.ok) return { unavailable: r.reason };
    await ctx.db.inscription.updateMany({ where: { id: String(p.id) }, data: { number: r.value.number, numberSource: r.source } });
    return { number: r.value.number, source: r.source };
  },
};

export async function runJobs(ctx: Ctx, n = 5): Promise<number> {
  const jobs: Job[] = await claimJobs(ctx.db, ctx.workerId, n);
  for (const job of jobs) {
    const h = handlers[job.type];
    try {
      if (!h) throw new Error(`no handler for job type ${job.type}`);
      const result = await h(ctx, job.payload as Record<string, unknown>);
      await completeJob(ctx.db, job.id, result ?? undefined);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const final = await failJob(ctx.db, job, msg);
      await ctx.log(final ? "error" : "warn", "jobs", `Job ${job.type} ${final ? "failed permanently" : "will retry"}`, { jobId: job.id, attempt: job.attempts, error: msg });
    }
  }
  return jobs.length;
}
