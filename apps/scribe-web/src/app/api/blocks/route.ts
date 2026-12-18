import { z } from "zod";
import { route, query } from "@/lib/server/http";
import { sources } from "@/lib/server/providers";
import { prisma } from "@/lib/server/db";

export const dynamic = "force-dynamic";
/** Recent blocks from the chain source, merged with Scribe's own decoded counts. */
export const GET = route(async ({ req }) => {
  const { from } = query(req, z.object({ from: z.coerce.number().int().min(0).optional() }));
  const esplora = sources().esplora;
  const blocks = await esplora.recentBlocks(from);
  const indexed = await prisma.block.findMany({ where: { height: { in: blocks.map((b) => b.height) } }, select: { height: true, runestones: true, etchings: true, mints: true, transfers: true, burns: true, cenotaphs: true, inscriptions: true } });
  const ix = new Map(indexed.map((b) => [b.height, b]));
  return { source: esplora.name, blocks: blocks.map((b) => ({ ...b, scribe: ix.get(b.height) ?? null })) };
});
