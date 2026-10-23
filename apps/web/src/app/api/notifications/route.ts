import { z } from "zod";
import { prisma } from "@radar/db";
import { ok, parseBody, route } from "@/lib/server/api";

export const dynamic = "force-dynamic";

/** GET /api/notifications — in-app inbox (delivered IN_APP notifications) + unread count. */
export const GET = route({ rpm: 240, auth: true }, async ({ session }) => {
  const where = { userId: session!.userId, channel: "IN_APP" as const, status: "DELIVERED" as const };
  const [items, unread] = await Promise.all([
    prisma.notificationDelivery.findMany({ where, orderBy: { createdAt: "desc" }, take: 30, include: { alertEvent: { include: { rule: { select: { name: true, type: true, chainId: true } } } } } }),
    prisma.notificationDelivery.count({ where: { ...where, readAt: null } }),
  ]);
  return ok({ items, unread });
});

const body = z.object({ ids: z.array(z.string()).max(200).optional(), all: z.boolean().optional() });

/** POST /api/notifications — mark read (ids or all). */
export const POST = route({ rpm: 60, auth: true }, async ({ req, session }) => {
  const b = await parseBody(req, body);
  const r = await prisma.notificationDelivery.updateMany({
    where: { userId: session!.userId, channel: "IN_APP", readAt: null, ...(b.all ? {} : { id: { in: b.ids ?? [] } }) },
    data: { readAt: new Date() },
  });
  return ok({ updated: r.count });
});
