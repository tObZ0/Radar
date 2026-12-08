import { z } from "zod";
import { prisma, type Prisma } from "@radar/db";
import { networkSlug, resolveNetwork } from "@radar/dna/server";
import { ok, parseQuery, route } from "@/lib/server/api";

const SORT = { updated: "updatedAt", pnl: "realizedPnlUsd", winRate: "winRate", txs: "totalTxs", early: "scoreEarlyEntry", profitability: "scoreProfitability", activity: "scoreActivity", consistency: "scoreConsistency" } as const;

/** Wallet Explorer: every profile analysed on this instance, filterable and sortable. */
export const GET = route({ rpm: 120 }, async ({ req }) => {
  const q = parseQuery(
    req,
    z.object({
      network: z.string().optional(),
      label: z.string().max(40).optional(),
      q: z.string().max(42).optional(),
      mode: z.enum(["all", "live", "demo"]).default("all"),
      sort: z.enum(Object.keys(SORT) as [keyof typeof SORT, ...(keyof typeof SORT)[]]).default("updated"),
      page: z.coerce.number().int().min(1).default(1),
    }),
  );
  const net = q.network ? resolveNetwork(q.network) : null;
  const where: Prisma.DnaProfileWhereInput = {
    ...(net ? { chainId: net.chainId } : {}),
    ...(q.label ? { labels: { has: q.label } } : {}),
    ...(q.q ? { address: { startsWith: q.q.toLowerCase() } } : {}),
    ...(q.mode === "live" ? { dataMode: "LIVE" } : q.mode === "demo" ? { dataMode: "DEMO" } : {}),
  };
  const take = 50;
  const [rows, total] = await Promise.all([
    prisma.dnaProfile.findMany({
      where,
      orderBy: { [SORT[q.sort]]: q.sort === "updated" || q.sort === "txs" ? "desc" : { sort: "desc", nulls: "last" } },
      skip: (q.page - 1) * take,
      take,
      select: { chainId: true, address: true, labels: true, dataMode: true, realizedPnlUsd: true, winRate: true, totalTxs: true, swaps: true, firstSeenAt: true, lastActiveAt: true, scoreConsistency: true, scoreEarlyEntry: true, scoreDiscipline: true, scoreProfitability: true, scoreAccumulation: true, scoreActivity: true, updatedAt: true },
    }),
    prisma.dnaProfile.count({ where }),
  ]);
  return ok({ total, page: q.page, pageSize: take, rows: rows.map((r) => ({ ...r, network: networkSlug(r.chainId) })) });
});
