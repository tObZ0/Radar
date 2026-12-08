import { prisma } from "@radar/db";
import type { DnaProfile } from "@radar/dna";
import { listNetworks, networkSlug } from "@radar/dna/server";
import { ok, route } from "@/lib/server/api";

const DAY = 86_400;

/** Overview of activity across wallets profiled on this instance (not a whole-chain view). */
export const GET = route({ rpm: 120 }, async ({ ws }) => {
  const recentRows = await prisma.dnaProfile.findMany({ orderBy: { updatedAt: "desc" }, take: 24 });
  const now = Math.floor(Date.now() / 1000);
  const profiles = recentRows.map((r) => ({ row: r, p: r.data as unknown as DnaProfile }));
  const ref = (r: (typeof recentRows)[number]) => ({ network: networkSlug(r.chainId), address: r.address, dataMode: r.dataMode });

  const recent = profiles.slice(0, 8).map(({ row, p }) => ({
    ...ref(row),
    labels: p.classifications.map((c) => c.label),
    realizedPnl: row.realizedPnlUsd,
    winRate: row.winRate,
    totalTxs: row.totalTxs,
    scores: { profitability: row.scoreProfitability, earlyEntry: row.scoreEarlyEntry, activity: row.scoreActivity },
    updatedAt: row.updatedAt,
  }));

  const trending = profiles
    .flatMap(({ row, p }) => [...p.trades].sort((a, b) => b.timestamp - a.timestamp).slice(0, 6).map((t) => ({ ...ref(row), hash: t.hash, side: t.side, symbol: t.token.symbol, token: t.token.address, usd: t.usdValue, timestamp: t.timestamp, pnl: t.realizedPnlUsd })))
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 14);

  const accumulation = profiles
    .flatMap(({ row, p }) =>
      p.positions
        .filter((x) => x.status === "open" && x.buys >= 2)
        .map((x) => {
          const recentBuys = p.trades.filter((t) => t.positionId === x.id && t.side === "buy" && t.timestamp >= now - 30 * DAY);
          return { ...ref(row), symbol: x.token.symbol, token: x.token.address, buys: x.buys, recentBuys: recentBuys.length, costUsd: x.costUsd, unrealized: x.unrealizedPnlUsd, lastBuy: recentBuys.length ? recentBuys[recentBuys.length - 1]!.timestamp : null, hash: x.entryTxs[x.entryTxs.length - 1] };
        }),
    )
    .filter((x) => x.recentBuys >= 1)
    .sort((a, b) => b.recentBuys - a.recentBuys || (b.costUsd ?? 0) - (a.costUsd ?? 0))
    .slice(0, 8);

  const earlyRows = await prisma.dnaProfile.findMany({ where: { scoreEarlyEntry: { not: null }, earlyEvaluated: { gte: 5 } }, orderBy: { scoreEarlyEntry: "desc" }, take: 6 });
  const early = earlyRows.map((r) => {
    const p = r.data as unknown as DnaProfile;
    const best = [...p.early.entries].filter((e) => e.hit).sort((a, b) => (b.change30d ?? b.change7d ?? 0) - (a.change30d ?? a.change7d ?? 0))[0];
    return { ...ref(r), score: r.scoreEarlyEntry, confidence: p.scores.earlyEntry.confidence, hits: p.early.hits, evaluated: p.early.evaluated, best: best ? { symbol: best.token.symbol, change: best.change30d ?? best.change7d, ageDays: best.tokenAgeAtEntrySeconds === null ? null : best.tokenAgeAtEntrySeconds / DAY, hash: best.hash } : null };
  });

  const alerts = await prisma.dnaAlert.findMany({ where: { workspaceId: ws.workspace.id }, orderBy: { createdAt: "desc" }, take: 8 });
  const grouped = await prisma.dnaProfile.groupBy({ by: ["chainId"], _count: { _all: true }, _sum: { swaps: true, totalTxs: true }, _max: { updatedAt: true } });
  const networks = listNetworks().map((n) => {
    const g = grouped.find((x) => x.chainId === n.chainId);
    return { ...n, profiles: g?._count._all ?? 0, swaps: g?._sum.swaps ?? 0, txs: g?._sum.totalTxs ?? 0, lastAnalysis: g?._max.updatedAt ?? null };
  });
  const jobs = await prisma.dnaAnalysis.groupBy({ by: ["status"], where: { createdAt: { gt: new Date(Date.now() - DAY * 1000) } }, _count: { _all: true } });

  return ok({
    recent,
    trending,
    accumulation,
    early,
    alerts: alerts.map((a) => ({ ...a, network: networkSlug(a.chainId) })),
    networks,
    jobs24h: Object.fromEntries(jobs.map((j) => [j.status, j._count._all])),
    totals: { profiles: await prisma.dnaProfile.count(), live: await prisma.dnaProfile.count({ where: { dataMode: "LIVE" } }) },
  });
});
