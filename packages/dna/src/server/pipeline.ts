import { ProviderError } from "@radar/core";
import { prisma, type DnaPlan, type Prisma } from "@radar/db";
import { classifyHistory } from "../classify";
import { buildProfile } from "../profile";
import { cpRank, directCounterparties, GRAPH_LIMITS } from "../relationships";
import { snapshotOf } from "../alerts";
import type { DnaProfile, NeighborSnapshot, NetworkContext } from "../types";
import { dnaConfig } from "./config";
import { getHistory, historySourceFor } from "./history";
import { resolveNetwork } from "./networks";
import { can, effectivePlan, limitsFor } from "./plans";
import { priceSourceFor } from "./prices";

/** Pipeline stages, in order, with the progress percentage reached when each starts. */
export const STAGES = [
  ["validate", 2, "Validating address"],
  ["network", 5, "Detecting network"],
  ["history", 10, "Retrieving transaction history"],
  ["classify", 45, "Classifying transactions"],
  ["neighbors", 50, "Expanding wallet relationships"],
  ["price-enrichment", 60, "Enriching with historical prices"],
  ["trading-metrics", 75, "Calculating trading metrics"],
  ["behavioral-patterns", 88, "Detecting behavioral patterns"],
  ["profile", 96, "Generating Wallet DNA profile"],
] as const;

const stageInfo = Object.fromEntries(STAGES.map(([k, p, label]) => [k, { p, label }]));

async function setStage(id: string, stage: string, detail?: string) {
  const s = stageInfo[stage];
  await prisma.dnaAnalysis.update({ where: { id }, data: { stage, progress: s?.p ?? undefined, detail: detail ?? s?.label ?? null } });
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]!);
      }
    }),
  );
  return out;
}

const withTimeout = <T>(p: Promise<T>, ms: number, fallback: T) => Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms))]);

export interface AnalyzeOptions {
  force?: boolean;
  plan: DnaPlan;
  onStage?: (stage: string, detail?: string) => Promise<void> | void;
}

/** Runs the full pipeline for one wallet and persists raw + derived data. */
export async function analyzeWallet(network: NetworkContext, address: string, opts: AnalyzeOptions): Promise<DnaProfile> {
  const cfg = dnaConfig();
  const stage = async (s: string, d?: string) => opts.onStage?.(s, d);
  const limits = limitsFor(opts.plan);
  await stage("history");
  const { history } = await getHistory(network, address, {
    force: opts.force,
    maxPages: network.demo ? 1 : limits.maxPages,
    onProgress: (p) => stage("history", `Retrieving ${p.stream}: page ${p.page}, ${p.items.toLocaleString("en-US")} records`),
  });

  await stage("classify");
  let neighbors: NeighborSnapshot[] = [];
  if (can(opts.plan, "relationshipGraph", network) && cfg.DNA_NEIGHBORS > 0) {
    await stage("neighbors");
    const cls = classifyHistory(history);
    const top = directCounterparties(history, cls.txs, () => undefined)
      .filter((s) => s.nativeTransfers > 0 || s.outCount > 0 || s.inCount >= 2)
      .sort((a, b) => cpRank(b) - cpRank(a))
      .slice(0, Math.min(cfg.DNA_NEIGHBORS, GRAPH_LIMITS.expandTop));
    const src = historySourceFor(network);
    neighbors = await mapLimit(top, 3, (s) => withTimeout(src.neighbor(s.address, network, history.wallet), 20_000, { address: s.address, funder: null, tokenReceipts: [], counterparties: [], isContract: null, error: "timeout" }));
  }

  const profile = await buildProfile(history, priceSourceFor(network), { neighbors, onStage: (s) => stage(s) });
  if (!can(opts.plan, "relationshipGraph", network)) profile.relationships.notes.unshift("Second-degree relationship inference is a Pro feature; only direct transfers are shown.");
  await saveProfile(profile);
  return profile;
}

export async function saveProfile(p: DnaProfile) {
  const s = p.scores;
  const row = {
    dataMode: p.dataMode === "demo" ? ("DEMO" as const) : ("LIVE" as const),
    engineVersion: p.engineVersion,
    generatedAt: new Date(p.generatedAt * 1000),
    totalTxs: p.metrics.totalTxs,
    swaps: p.metrics.swaps,
    tokensTraded: p.metrics.tokensTraded,
    closedPositions: p.metrics.closedPositions,
    realizedPnlUsd: p.metrics.realizedPnlUsd.value,
    winRate: p.metrics.winRate.value,
    medianHoldSeconds: p.metrics.medianHoldingSeconds.value,
    earlyHits: p.early.hits,
    earlyEvaluated: p.early.evaluated,
    labels: p.classifications.map((c) => c.key),
    scoreProfitability: s.profitability.value,
    scoreEarlyEntry: s.earlyEntry.value,
    scoreDiscipline: s.discipline.value,
    scoreConsistency: s.consistency.value,
    scoreAccumulation: s.accumulation.value,
    scoreActivity: s.activity.value,
    lastActiveAt: p.metrics.lastActive ? new Date(p.metrics.lastActive * 1000) : null,
    firstSeenAt: p.metrics.firstSeen ? new Date(p.metrics.firstSeen * 1000) : null,
    coverageComplete: p.quality.coverage.complete,
    data: p as unknown as Prisma.InputJsonValue,
  };
  await prisma.$transaction([
    prisma.dnaProfile.upsert({ where: { chainId_address: { chainId: p.network.chainId, address: p.wallet } }, create: { chainId: p.network.chainId, address: p.wallet, ...row }, update: row }),
    prisma.dnaSnapshot.create({ data: { chainId: p.network.chainId, address: p.wallet, snapshot: snapshotOf(p) as unknown as Prisma.InputJsonValue } }),
  ]);
}

export async function loadProfile(chainId: number, address: string): Promise<{ profile: DnaProfile; updatedAt: Date } | null> {
  const row = await prisma.dnaProfile.findUnique({ where: { chainId_address: { chainId, address: address.toLowerCase() } } });
  return row ? { profile: row.data as unknown as DnaProfile, updatedAt: row.updatedAt } : null;
}

/** Execute a queued analysis job (used by both inline mode and the queue worker). */
export async function runAnalysisJob(id: string): Promise<void> {
  const claimed = await prisma.dnaAnalysis.updateMany({ where: { id, status: "QUEUED" }, data: { status: "RUNNING", startedAt: new Date(), stage: "validate", progress: 2 } });
  if (!claimed.count) return; // already taken by another runner
  const job = await prisma.dnaAnalysis.findUniqueOrThrow({ where: { id } });
  try {
    await setStage(id, "network");
    const network = resolveNetwork(job.chainId);
    if (!network) throw new ProviderError("UNSUPPORTED", `Network ${job.chainId} is not enabled`);
    const plan = job.workspaceId ? await effectivePlan(job.workspaceId) : "FREE";
    await analyzeWallet(network, job.address, { force: job.force, plan, onStage: (s, d) => setStage(id, s, d) });
    await prisma.dnaAnalysis.update({ where: { id }, data: { status: "COMPLETE", progress: 100, stage: "complete", detail: "Profile ready", finishedAt: new Date() } });
  } catch (e) {
    const code = e instanceof ProviderError ? e.code : "INTERNAL";
    const msg = (e as Error).message?.slice(0, 500) ?? "Analysis failed";
    await prisma.dnaAnalysis.update({ where: { id }, data: { status: "FAILED", error: msg, errorCode: code, finishedAt: new Date() } });
  }
}

/** Jobs stuck in RUNNING (crashed process) are failed so they can be retried. */
export async function failStaleJobs(maxAgeMin = 15) {
  const cutoff = new Date(Date.now() - maxAgeMin * 60_000);
  return prisma.dnaAnalysis.updateMany({ where: { status: { in: ["RUNNING", "QUEUED"] }, createdAt: { lt: cutoff } }, data: { status: "FAILED", error: "Analysis did not finish in time and was abandoned", errorCode: "TIMEOUT", finishedAt: new Date() } });
}
