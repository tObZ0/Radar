import { route, HttpError } from "@/lib/server/api";
import { BURST_BUDGET_MS, embeddedIndexer, indexerLog, runBurst } from "@/lib/server/indexer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Runs one embedded-indexer burst and reports what it did. Called by Vercel
 * Cron (which sends `Authorization: Bearer $CRON_SECRET` when CRON_SECRET is
 * set). Without a secret the endpoint stays callable, but the lease and the
 * 20 s minimum gap make repeated calls a no-op, so it cannot be used to
 * multiply work.
 */
export const GET = route({ rpm: 10 }, async ({ req }) => {
  if (!embeddedIndexer()) throw new HttpError(404, "Embedded indexer is not enabled on this deployment", "NOT_ENABLED");
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) throw new HttpError(401, "Unauthorized", "UNAUTHENTICATED");
  return runBurst({ budgetMs: BURST_BUDGET_MS, minGapMs: 20_000, log: indexerLog });
});
