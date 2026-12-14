import { z } from "zod";
import { prisma } from "@rune/db";
import { resolveRune, validateAddress } from "@rune/intel";
import { body, HttpError, route } from "@/lib/server/api";

const Item = z.object({
  kind: z.enum(["RUNE", "WALLET", "TX"]),
  ref: z.string().trim().min(1).max(120),
  label: z.string().trim().max(80).optional(),
  note: z.string().trim().max(2000).optional(),
});

export const POST = route<{ id: string }>({ auth: true, rpm: 60 }, async ({ req, user, params }) => {
  const list = await prisma.watchlist.findFirst({ where: { id: params.id, userId: user!.id }, include: { _count: { select: { items: true } } } });
  if (!list) throw new HttpError(404, "Watchlist not found", "NOT_FOUND");
  if (list._count.items >= 500) throw new HttpError(400, "A watchlist holds at most 500 items", "LIMIT");
  const b = await body(req, Item);
  let ref = b.ref;
  if (b.kind === "RUNE") ref = (await resolveRune(b.ref)).id;
  else if (b.kind === "WALLET") ref = validateAddress(b.ref);
  else if (!/^[0-9a-fA-F]{64}$/.test(ref)) throw new HttpError(400, "A transaction id is 64 hex characters", "INVALID_INPUT");
  else ref = ref.toLowerCase();
  const item = await prisma.watchlistItem.create({ data: { watchlistId: list.id, kind: b.kind, ref, label: b.label || null, note: b.note || null } });
  return { item };
});
