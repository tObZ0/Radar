import { z } from "zod";
import { prisma } from "@radar/db";
import { HttpError, ok, parseBody, route } from "@/lib/server/api";

export const dynamic = "force-dynamic";
const patch = z.object({
  label: z.string().trim().max(80).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
  position: z.number().int().min(0).max(10_000).optional(),
  watchlistId: z.string().optional(),
});

async function own(itemId: string, userId: string) {
  const i = await prisma.watchlistItem.findFirst({ where: { id: itemId, watchlist: { userId } } });
  if (!i) throw new HttpError(404, "NOT_FOUND", "Item not found");
  return i;
}

/** PATCH /api/watchlists/items/:itemId — edit label/note, reorder, or move to another list. */
export const PATCH = route<{ itemId: string }>({ rpm: 60, auth: true }, async ({ req, params, session }) => {
  await own(params.itemId, session!.userId);
  const b = await parseBody(req, patch);
  if (b.watchlistId) {
    const target = await prisma.watchlist.findFirst({ where: { id: b.watchlistId, userId: session!.userId } });
    if (!target) throw new HttpError(404, "NOT_FOUND", "Target watchlist not found");
  }
  try {
    return ok(await prisma.watchlistItem.update({ where: { id: params.itemId }, data: b }));
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw new HttpError(409, "DUPLICATE", "Item already exists in target list");
    throw e;
  }
});

/** DELETE /api/watchlists/items/:itemId */
export const DELETE = route<{ itemId: string }>({ rpm: 60, auth: true }, async ({ params, session }) => {
  await own(params.itemId, session!.userId);
  await prisma.watchlistItem.delete({ where: { id: params.itemId } });
  return ok({ deleted: true });
});
