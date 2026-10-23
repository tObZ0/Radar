import { z } from "zod";
import { prisma } from "@radar/db";
import { HttpError, ok, parseBody, route } from "@/lib/server/api";
import { limitsFor } from "@/lib/server/limits";

export const dynamic = "force-dynamic";

/** GET /api/watchlists — the user's watchlists with items. Creates a default list on first use. */
export const GET = route({ rpm: 120, auth: true }, async ({ session }) => {
  const userId = session!.userId;
  let lists = await prisma.watchlist.findMany({ where: { userId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], include: { items: { orderBy: [{ position: "asc" }, { createdAt: "asc" }] } } });
  if (!lists.length) {
    await prisma.watchlist.create({ data: { userId, name: "Default" } });
    lists = await prisma.watchlist.findMany({ where: { userId }, include: { items: true } });
  }
  return ok(lists);
});

const createBody = z.object({ name: z.string().trim().min(1).max(60) });

/** POST /api/watchlists — create a list. */
export const POST = route({ rpm: 30, auth: true }, async ({ req, session }) => {
  const { name } = await parseBody(req, createBody);
  const count = await prisma.watchlist.count({ where: { userId: session!.userId } });
  if (count >= limitsFor(session!.userId).watchlists) throw new HttpError(403, "LIMIT_REACHED", "Watchlist limit reached");
  try {
    return ok(await prisma.watchlist.create({ data: { userId: session!.userId, name, position: count }, include: { items: true } }));
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw new HttpError(409, "DUPLICATE", "A watchlist with that name exists");
    throw e;
  }
});
