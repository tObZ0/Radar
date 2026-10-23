import { z } from "zod";
import { getChain } from "@radar/chains";
import { prisma, type Prisma } from "@radar/db";
import { ok, parseQuery, route } from "@/lib/server/api";
import { withTokens } from "@/lib/server/pools";

export const dynamic = "force-dynamic";
const addr = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const q = z.object({
  chain: z.string().optional(),
  pool: addr.optional(),
  token: addr.optional(),
  type: z.enum(["SWAP", "MINT", "BURN"]).optional(),
  minUsd: z.coerce.number().nonnegative().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().optional(),
});

/** GET /api/liquidity/events — indexed Swap/Mint/Burn events with filters. */
export const GET = route({ rpm: 60 }, async ({ req }) => {
  const f = parseQuery(req, q);
  const chain = f.chain ? getChain(f.chain) : undefined;
  const poolWhere: Prisma.PoolWhereInput | undefined = f.pool
    ? { address: f.pool.toLowerCase() }
    : f.token
      ? { OR: [{ token0: f.token.toLowerCase() }, { token1: f.token.toLowerCase() }] }
      : undefined;
  const rows = await prisma.poolEvent.findMany({
    where: {
      ...(chain ? { chainId: chain.id } : {}),
      ...(f.type ? { type: f.type } : {}),
      ...(f.minUsd != null ? { amountUsd: { gte: f.minUsd } } : {}),
      ...(poolWhere ? { pool: poolWhere } : {}),
    },
    orderBy: [{ blockNumber: "desc" }, { logIndex: "desc" }, { id: "desc" }],
    take: f.limit + 1,
    ...(f.cursor ? { cursor: { id: f.cursor }, skip: 1 } : {}),
    include: { pool: { select: { address: true, dexId: true, token0: true, token1: true, chainId: true, kind: true } } },
  });
  const page = rows.slice(0, f.limit);
  const pools = await withTokens(page.map((r) => r.pool));
  return ok(
    page.map((r, i) => ({ ...r, pool: pools[i] })),
    { cursor: rows.length > f.limit ? page.at(-1)!.id : null, source: "RADAR indexer (DEX event logs)" },
  );
});
