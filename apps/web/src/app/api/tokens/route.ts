import { z } from "zod";
import { getChain } from "@radar/chains";
import { prisma } from "@radar/db";
import { ok, parseQuery, route } from "@/lib/server/api";

export const dynamic = "force-dynamic";
const q = z.object({ chain: z.string().optional(), q: z.string().max(60).optional(), limit: z.coerce.number().int().min(1).max(100).default(50), cursor: z.string().optional() });

/** GET /api/tokens — tokens RADAR has indexed (from pool discovery) or looked up. */
export const GET = route({ rpm: 60 }, async ({ req }) => {
  const f = parseQuery(req, q);
  const chain = f.chain ? getChain(f.chain) : undefined;
  const rows = await prisma.token.findMany({
    where: { ...(chain ? { chainId: chain.id } : {}), ...(f.q ? { OR: [{ symbol: { contains: f.q, mode: "insensitive" } }, { name: { contains: f.q, mode: "insensitive" } }] } : {}) },
    orderBy: [{ firstSeenAt: "desc" }, { id: "desc" }],
    take: f.limit + 1,
    ...(f.cursor ? { cursor: { id: f.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, f.limit);
  return ok(page, { cursor: rows.length > f.limit ? page.at(-1)!.id : null, source: "RADAR database" });
});
