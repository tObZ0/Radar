import { z } from "zod";
import { prisma } from "@rune/db";
import { body, HttpError, route } from "@/lib/server/api";

type P = { id: string; itemId: string };
async function own(p: P, userId: string) {
  const it = await prisma.watchlistItem.findFirst({ where: { id: p.itemId, watchlistId: p.id, watchlist: { userId } } });
  if (!it) throw new HttpError(404, "Item not found", "NOT_FOUND");
}

export const PATCH = route<P>({ auth: true }, async ({ req, user, params }) => {
  await own(params, user!.id);
  const b = await body(req, z.object({ label: z.string().trim().max(80).nullable().optional(), note: z.string().trim().max(2000).nullable().optional() }));
  return { item: await prisma.watchlistItem.update({ where: { id: params.itemId }, data: b }) };
});

export const DELETE = route<P>({ auth: true }, async ({ user, params }) => {
  await own(params, user!.id);
  await prisma.watchlistItem.delete({ where: { id: params.itemId } });
  return { ok: true };
});
