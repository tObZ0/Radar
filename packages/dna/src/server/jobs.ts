import { prisma } from "@radar/db";
import { ENGINE_VERSION, type NetworkContext } from "../types";
import { dnaConfig } from "./config";
import { runAnalysisJob } from "./pipeline";

export const DNA_QUEUE = "dna-analysis";

type Enqueuer = (jobId: string) => Promise<void>;
let queueEnqueuer: Enqueuer | null = null;

/** The web app registers a BullMQ producer here when DNA_JOB_MODE=queue. */
export function setQueueEnqueuer(fn: Enqueuer | null) {
  queueEnqueuer = fn;
}

type InlineRunner = (task: () => Promise<void>) => void;
let inlineRunner: InlineRunner = (task) => {
  setImmediate(() => void task());
};

/**
 * How inline analyses run after the response. The web app registers Next's
 * after() so serverless platforms keep the function alive until the job ends.
 */
export function setInlineRunner(fn: InlineRunner) {
  inlineRunner = fn;
}

export interface EnqueueResult {
  analysisId: string | null;
  status: "queued" | "running" | "fresh";
  profileUpdatedAt?: Date;
}

/**
 * Start (or join) an analysis. A recent active job for the same wallet is
 * reused; a fresh profile is returned without re-analysis unless forced.
 */
export async function enqueueAnalysis(network: NetworkContext, address: string, opts: { workspaceId?: string; force?: boolean }): Promise<EnqueueResult> {
  const cfg = dnaConfig();
  const a = address.toLowerCase();
  const active = await prisma.dnaAnalysis.findFirst({ where: { chainId: network.chainId, address: a, status: { in: ["QUEUED", "RUNNING"] }, createdAt: { gt: new Date(Date.now() - 15 * 60_000) } }, orderBy: { createdAt: "desc" } });
  if (active) return { analysisId: active.id, status: active.status === "RUNNING" ? "running" : "queued" };
  if (!opts.force) {
    const p = await prisma.dnaProfile.findUnique({ where: { chainId_address: { chainId: network.chainId, address: a } }, select: { updatedAt: true, engineVersion: true } });
    // A profile from an older engine is re-analysed even when fresh.
    if (p && p.engineVersion === ENGINE_VERSION && Date.now() - p.updatedAt.getTime() < cfg.DNA_PROFILE_TTL_MIN * 60_000) return { analysisId: null, status: "fresh", profileUpdatedAt: p.updatedAt };
  }
  const job = await prisma.dnaAnalysis.create({ data: { chainId: network.chainId, address: a, workspaceId: opts.workspaceId, force: Boolean(opts.force), dataMode: network.demo ? "DEMO" : "LIVE" } });
  if (cfg.DNA_JOB_MODE === "queue" && queueEnqueuer) await queueEnqueuer(job.id);
  else inlineRunner(() => runAnalysisJob(job.id));
  return { analysisId: job.id, status: "queued" };
}
