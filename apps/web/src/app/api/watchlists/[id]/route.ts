import { z } from "zod";
import { prisma } from "@rune/db";
import { body, HttpError, route } from "@/lib/server/api";

async function own(id: string, userId: string) {
  const l = await prisma.watchlist.findFirst({ where: { id, userId } });
  if (!l) throw new HttpError(404, "Watchlist not found", "NOT_FOUND");
  return l;
}

export const PATCH = route<{ id: string }>({ auth: true }, async ({ req, user, params }) => {
  await own(params.id, user!.id);
  const b = await body(req, z.object({ name: z.string().trim().min(1).max(60) }));
  return { watchlist: await prisma.watchlist.update({ where: { id: params.id }, data: { name: b.name } }) };
});

export const DELETE = route<{ id: string }>({ auth: true }, async ({ user, params }) => {
  await own(params.id, user!.id);
  await prisma.watchlist.delete({ where: { id: params.id } });
  return { ok: true };
});
