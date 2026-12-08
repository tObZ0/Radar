import "server-only";
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import { DNA_QUEUE, dnaConfig, setQueueEnqueuer } from "@radar/dna/server";

let done = false;

/** Register the BullMQ producer once when DNA_JOB_MODE=queue. */
export function ensureQueue() {
  if (done) return;
  done = true;
  const cfg = dnaConfig();
  if (cfg.DNA_JOB_MODE !== "queue" || !cfg.REDIS_URL) return;
  const q = new Queue(DNA_QUEUE, { connection: new Redis(cfg.REDIS_URL, { maxRetriesPerRequest: null }) });
  setQueueEnqueuer(async (analysisId) => {
    await q.add("analyze", { analysisId }, { jobId: analysisId, attempts: 1, removeOnComplete: 1000, removeOnFail: 1000 });
  });
}
