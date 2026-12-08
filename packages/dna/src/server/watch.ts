import { prisma, type Prisma } from "@radar/db";
import { DEFAULT_THRESHOLDS, diffProfiles, snapshotOf, type AlertThresholds, type ProfileSnapshot } from "../alerts";
import { dnaConfig } from "./config";
import { resolveNetwork } from "./networks";
import { enqueueDeliveries } from "./delivery";
import { analyzeWallet } from "./pipeline";
import { can, effectivePlan } from "./plans";

export function thresholdsOf(raw: unknown, customAllowed: boolean): AlertThresholds {
  if (!customAllowed) return DEFAULT_THRESHOLDS;
  return { ...DEFAULT_THRESHOLDS, ...(raw && typeof raw === "object" ? (raw as Partial<AlertThresholds>) : {}) };
}

/**
 * Re-analyse a watched wallet and record alerts for anything new since the
 * last check. The first check only stores a baseline snapshot.
 */
export async function checkWatch(watchId: string): Promise<{ created: number; baseline: boolean }> {
  const w = await prisma.dnaWatch.findUniqueOrThrow({ where: { id: watchId } });
  const network = resolveNetwork(w.chainId);
  if (!network) throw new Error(`Network ${w.chainId} is not enabled`);
  const plan = await effectivePlan(w.workspaceId);
  try {
    const profile = await analyzeWallet(network, w.address, { force: true, plan });
    const prev = w.lastSnapshot as unknown as ProfileSnapshot | null;
    let created = 0;
    if (prev) {
      const alerts = diffProfiles(prev, profile, thresholdsOf(w.thresholds, can(plan, "customAlerts", network)));
      if (alerts.length) {
        const r = await prisma.dnaAlert.createMany({
          data: alerts.map((a) => ({ workspaceId: w.workspaceId, watchId: w.id, chainId: w.chainId, address: w.address, kind: a.kind, dedupeKey: a.dedupeKey, title: a.title, body: a.body, severity: a.severity, txHash: a.hash, token: a.token, occurredAt: new Date(a.timestamp * 1000) })),
          skipDuplicates: true,
        });
        created = r.count;
        // Fill the delivery outbox right away; the worker's delivery loop also picks up anything missed here.
        if (created) await enqueueDeliveries({ workspaceId: w.workspaceId }).catch(() => 0);
      }
    }
    await prisma.dnaWatch.update({ where: { id: w.id }, data: { lastCheckedAt: new Date(), lastSnapshot: snapshotOf(profile) as unknown as Prisma.InputJsonValue, lastError: null } });
    return { created, baseline: !prev };
  } catch (e) {
    await prisma.dnaWatch.update({ where: { id: w.id }, data: { lastCheckedAt: new Date(), lastError: (e as Error).message.slice(0, 300) } });
    throw e;
  }
}

/** Check every enabled watch whose last check is older than the interval. */
export async function checkDueWatches(limit = 20, log: (m: string, x?: unknown) => void = () => {}) {
  const cutoff = new Date(Date.now() - dnaConfig().DNA_WATCH_INTERVAL_MIN * 60_000);
  const due = await prisma.dnaWatch.findMany({ where: { enabled: true, OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: cutoff } }] }, orderBy: { lastCheckedAt: { sort: "asc", nulls: "first" } }, take: limit });
  let alerts = 0;
  for (const w of due) {
    try {
      alerts += (await checkWatch(w.id)).created;
    } catch (e) {
      log("watch check failed", { id: w.id, err: (e as Error).message });
    }
  }
  return { checked: due.length, alerts };
}
