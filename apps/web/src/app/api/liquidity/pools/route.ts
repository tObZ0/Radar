import { z } from "zod";
import { getChain } from "@radar/chains";
import { prisma, type Prisma } from "@radar/db";
import { ok, parseQuery, route } from "@/lib/server/api";
import { withTokens } from "@/lib/server/pools";

export const dynamic = "force-dynamic";
const q = z.object({
  chain: z.string().optional(),
  token: z.string().regex(/^0x[0-9a-fA-F]{40}$/).optional(),
  dex: z.string().max(40).optional(),
  sort: z.enum(["new", "active"]).default("new"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().optional(),
});

/** GET /api/liquidity/pools — pools discovered by the indexer from DEX factory events. */
export const GET = route({ rpm: 60 }, async ({ req }) => {
  const f = parseQuery(req, q);
  const chain = f.chain ? getChain(f.chain) : undefined;
  const t = f.token?.toLowerCase();
  const where: Prisma.PoolWhereInput = {
    ...(chain ? { chainId: chain.id } : {}),
    ...(t ? { OR: [{ token0: t }, { token1: t }] } : {}),
    ...(f.dex ? { dexId: f.dex } : {}),
  };
  const rows = await prisma.pool.findMany({
    where,
    orderBy: f.sort === "new" ? [{ createdBlock: { sort: "desc", nulls: "last" } }, { id: "desc" }] : [{ lastEventAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
    take: f.limit + 1,
    ...(f.cursor ? { cursor: { id: f.cursor }, skip: 1 } : {}),
    include: { _count: { select: { events: true } } },
  });
  const page = rows.slice(0, f.limit);
  return ok(await withTokens(page), { cursor: rows.length > f.limit ? page.at(-1)!.id : null, source: "RADAR indexer" });
});
