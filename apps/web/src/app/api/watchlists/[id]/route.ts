import { z } from "zod";
import { prisma } from "@radar/db";
import { HttpError, ok, parseBody, route } from "@/lib/server/api";

export const dynamic = "force-dynamic";
const patch = z.object({ name: z.string().trim().min(1).max(60).optional(), position: z.number().int().min(0).max(1000).optional() });

async function own(id: string, userId: string) {
  const w = await prisma.watchlist.findFirst({ where: { id, userId } });
  if (!w) throw new HttpError(404, "NOT_FOUND", "Watchlist not found");
  return w;
}

/** PATCH /api/watchlists/:id — rename / reorder. */
export const PATCH = route<{ id: string }>({ rpm: 60, auth: true }, async ({ req, params, session }) => {
  await own(params.id, session!.userId);
  const data = await parseBody(req, patch);
  return ok(await prisma.watchlist.update({ where: { id: params.id }, data }));
});

/** DELETE /api/watchlists/:id */
export const DELETE = route<{ id: string }>({ rpm: 30, auth: true }, async ({ params, session }) => {
  await own(params.id, session!.userId);
  await prisma.watchlist.delete({ where: { id: params.id } });
  return ok({ deleted: true });
});
