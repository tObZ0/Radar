import { z } from "zod";
import { getChain } from "@radar/chains";
import { prisma, Prisma } from "@radar/db";
import { ok, parseQuery, route } from "@/lib/server/api";
import { withTokens } from "@/lib/server/pools";

export const dynamic = "force-dynamic";
const q = z.object({
  chain: z.string().optional(),
  view: z.enum(["new-pools", "new-tokens", "active", "volume", "liquidity-change", "transfers"]).default("new-pools"),
  hours: z.coerce.number().min(1).max(24 * 30).default(24),
  minVolumeUsd: z.coerce.number().nonnegative().default(0),
  verified: z.enum(["any", "yes", "no"]).default("any"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/**
 * GET /api/discover — rankings computed only from indexed measurements over a time window.
 * Every row carries the measured value it is ranked by.
 */
export const GET = route({ rpm: 60 }, async ({ req }) => {
  const f = parseQuery(req, q);
  const chain = f.chain ? getChain(f.chain) : undefined;
  const since = new Date(Date.now() - f.hours * 3_600_000);
  const chainSql = chain ? Prisma.sql`AND p."chainId" = ${chain.id}` : Prisma.empty;

  if (f.view === "new-pools") {
    const rows = await prisma.pool.findMany({ where: { ...(chain ? { chainId: chain.id } : {}), createdAt: { gte: since } }, orderBy: { createdAt: "desc" }, take: f.limit });
    return ok({ view: f.view, rows: await withTokens(rows), metric: "createdAt" });
  }
  if (f.view === "new-tokens") {
    const rows = await prisma.token.findMany({
      where: { ...(chain ? { chainId: chain.id } : {}), firstSeenAt: { gte: since }, ...(f.verified === "yes" ? { verified: true } : f.verified === "no" ? { verified: false } : {}) },
      orderBy: { firstSeenAt: "desc" },
      take: f.limit,
    });
    return ok({ view: f.view, rows, metric: "firstSeenAt" });
  }
  if (f.view === "transfers") {
    const tokenChain = chain ? Prisma.sql`AND "chainId" = ${chain.id}` : Prisma.empty;
    const rows = await prisma.$queryRaw<{ chainId: number; token: string; transfers: bigint; senders: bigint }[]>`
      SELECT "chainId", token, COUNT(*)::bigint AS transfers, COUNT(DISTINCT "from")::bigint AS senders
      FROM "TokenTransfer" WHERE timestamp >= ${since} ${tokenChain}
      GROUP BY "chainId", token ORDER BY transfers DESC LIMIT ${f.limit}`;
    const toks = rows.length ? await prisma.token.findMany({ where: { OR: rows.map((r) => ({ chainId: r.chainId, address: r.token })) } }) : [];
    return ok({ view: f.view, metric: "indexed transfers (watched scope)", rows: rows.map((r) => ({ ...r, tokenMeta: toks.find((t) => t.chainId === r.chainId && t.address === r.token) ?? null })) });
  }
  // Pool-event aggregations
  const agg = await prisma.$queryRaw<{ poolId: string; swaps: bigint; volumeUsd: number | null; mintUsd: number | null; burnUsd: number | null; lastAt: Date }[]>`
    SELECT e."poolId",
      COUNT(*) FILTER (WHERE e.type = 'SWAP')::bigint AS swaps,
      SUM(e."amountUsd") FILTER (WHERE e.type = 'SWAP') AS "volumeUsd",
      SUM(e."amountUsd") FILTER (WHERE e.type = 'MINT') AS "mintUsd",
      SUM(e."amountUsd") FILTER (WHERE e.type = 'BURN') AS "burnUsd",
      MAX(e.timestamp) AS "lastAt"
    FROM "PoolEvent" e JOIN "Pool" p ON p.id = e."poolId"
    WHERE e.timestamp >= ${since} ${chainSql}
    GROUP BY e."poolId"`;
  let ranked = agg.map((a) => ({ ...a, swaps: Number(a.swaps), netLiquidityUsd: a.mintUsd != null || a.burnUsd != null ? (a.mintUsd ?? 0) - (a.burnUsd ?? 0) : null }));
  if (f.minVolumeUsd > 0) ranked = ranked.filter((r) => (r.volumeUsd ?? 0) >= f.minVolumeUsd);
  if (f.view === "active") ranked.sort((a, b) => b.swaps - a.swaps);
  if (f.view === "volume") ranked = ranked.filter((r) => r.volumeUsd != null).sort((a, b) => b.volumeUsd! - a.volumeUsd!);
  if (f.view === "liquidity-change") ranked = ranked.filter((r) => r.netLiquidityUsd != null).sort((a, b) => Math.abs(b.netLiquidityUsd!) - Math.abs(a.netLiquidityUsd!));
  ranked = ranked.slice(0, f.limit);
  const pools = await prisma.pool.findMany({ where: { id: { in: ranked.map((r) => r.poolId) } } });
  const withMeta = await withTokens(pools);
  const pm = new Map(withMeta.map((p) => [p.id, p]));
  return ok({ view: f.view, metric: f.view === "active" ? "swap count" : f.view === "volume" ? "USD swap volume (stable/native leg)" : "net USD liquidity added − removed", rows: ranked.map((r) => ({ ...r, pool: pm.get(r.poolId) })) });
});
