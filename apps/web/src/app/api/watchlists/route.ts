import { z } from "zod";
import { prisma } from "@rune/db";
import { body, route } from "@/lib/server/api";
import { decorateItems } from "@/lib/server/watch";

export const GET = route({ auth: true }, async ({ user }) => {
  const lists = await prisma.watchlist.findMany({ where: { userId: user!.id }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], include: { items: { orderBy: { createdAt: "desc" } } } });
  return { watchlists: await Promise.all(lists.map(async (l) => ({ id: l.id, name: l.name, createdAt: l.createdAt, items: await decorateItems(l.items) }))) };
});

export const POST = route({ auth: true, rpm: 30 }, async ({ req, user }) => {
  const b = await body(req, z.object({ name: z.string().trim().min(1).max(60) }));
  const count = await prisma.watchlist.count({ where: { userId: user!.id } });
  return { watchlist: await prisma.watchlist.create({ data: { userId: user!.id, name: b.name, position: count } }) };
});
