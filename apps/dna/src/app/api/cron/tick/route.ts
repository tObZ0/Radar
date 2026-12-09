import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { checkDueWatches, dnaConfig, failStaleJobs, processDeliveries } from "@radar/dna/server";
import { log } from "@/lib/server/log";

/**
 * Serverless replacement for the DNA worker's loops: fail stale analysis jobs,
 * run due watch checks and deliver pending alerts. Called by Vercel Cron with
 * `Authorization: Bearer $CRON_SECRET`; disabled when CRON_SECRET is unset.
 * Do not run it alongside the DNA worker.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function GET(req: NextRequest) {
  const secret = dnaConfig().CRON_SECRET;
  if (!secret) return NextResponse.json({ ok: false, error: { code: "CRON_DISABLED", message: "CRON_SECRET is not set" } }, { status: 503 });
  if (!same(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ ok: false, error: { code: "UNAUTHORIZED", message: "Unauthorized" } }, { status: 401 });
  const t0 = Date.now();
  try {
    const stale = await failStaleJobs();
    const watches = await checkDueWatches(10, (m, x) => log.warn(x, m));
    const deliveries = await processDeliveries({ limit: 50, concurrency: 5, log: (m, x) => log.warn(x, m) });
    const result = { staleJobs: stale.count, watches, deliveries, ms: Date.now() - t0 };
    log.info(result, "cron tick");
    return NextResponse.json({ ok: true, data: result });
  } catch (e) {
    log.error({ err: (e as Error).message }, "cron tick failed");
    return NextResponse.json({ ok: false, error: { code: "TICK_FAILED", message: "The scheduled run failed; see the server log." } }, { status: 500 });
  }
}
