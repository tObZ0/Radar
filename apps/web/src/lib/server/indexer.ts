import "server-only";
import { after } from "next/server";
import { runBurst } from "@rune/worker/serverless";
import { log } from "./log";

/**
 * Embedded indexer (EMBEDDED_INDEXER=true): for deployments without an
 * always-on worker host. Each burst indexes toward the chain tip and runs
 * alerts, delivery and due jobs within BURST_BUDGET_MS. Bursts are started by
 * Vercel Cron (/api/cron/index) and, after the response is sent, by visits to
 * the status, overview and block endpoints. A lease guarantees one burst at a
 * time, and bursts stand down while a dedicated worker is heartbeating.
 */
export const BURST_BUDGET_MS = 50_000;

export const embeddedIndexer = () => process.env.EMBEDDED_INDEXER === "true";

/** Schedules a burst after the current response if the last one is over 45 s old. */
export function kickIndexer() {
  if (!embeddedIndexer()) return;
  after(async () => {
    try {
      const r = await runBurst({ budgetMs: BURST_BUDGET_MS, minGapMs: 45_000, log });
      if (r.ran) log.info(r, "embedded indexer burst");
    } catch (e) {
      log.error({ err: (e as Error).message }, "embedded indexer burst failed");
    }
  });
}

export { runBurst, log as indexerLog };
