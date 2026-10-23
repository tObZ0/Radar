import { z } from "zod";
import { prisma } from "@radar/db";
import { HttpError, ok, parseBody, route } from "@/lib/server/api";
import { addressParam, chainParam } from "@/lib/server/validators";
import { limitsFor } from "@/lib/server/limits";

export const dynamic = "force-dynamic";
const body = z.object({
  kind: z.enum(["TOKEN", "WALLET", "POOL", "DEPLOYER"]),
  chain: chainParam,
  address: addressParam,
  label: z.string().trim().max(80).optional(),
  note: z.string().trim().max(500).optional(),
});

/** POST /api/watchlists/:id/items — add an item (idempotent on kind+chain+address). */
export const POST = route<{ id: string }>({ rpm: 60, auth: true }, async ({ req, params, session }) => {
  const w = await prisma.watchlist.findFirst({ where: { id: params.id, userId: session!.userId } });
  if (!w) throw new HttpError(404, "NOT_FOUND", "Watchlist not found");
  const b = await parseBody(req, body);
  const total = await prisma.watchlistItem.count({ where: { watchlist: { userId: session!.userId } } });
  if (total >= limitsFor(session!.userId).watchlistItems) throw new HttpError(403, "LIMIT_REACHED", "Watchlist item limit reached");
  const item = await prisma.watchlistItem.upsert({
    where: { watchlistId_kind_chainId_address: { watchlistId: w.id, kind: b.kind, chainId: b.chain.id, address: b.address.toLowerCase() } },
    create: { watchlistId: w.id, kind: b.kind, chainId: b.chain.id, address: b.address.toLowerCase(), label: b.label, note: b.note, position: total },
    update: { label: b.label ?? undefined, note: b.note ?? undefined },
  });
  return ok(item);
});
