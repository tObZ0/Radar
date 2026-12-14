import { z } from "zod";
import { prisma } from "@rune/db";
import { body, query, route } from "@/lib/server/api";

export const dynamic = "force-dynamic";

/** In-app notification feed with the delivery status of other channels. */
export const GET = route({ auth: true, rpm: 240 }, async ({ req, user }) => {
  const q = query(req, z.object({ unread: z.enum(["true", "false"]).optional(), limit: z.coerce.number().int().min(1).max(100).default(50), before: z.string().datetime().optional() }));
  const rows = await prisma.notificationDelivery.findMany({
    where: { userId: user!.id, channel: "IN_APP", ...(q.unread === "true" ? { readAt: null } : {}), ...(q.before ? { createdAt: { lt: new Date(q.before) } } : {}) },
    orderBy: { createdAt: "desc" },
    take: q.limit,
    include: { alertEvent: { include: { rule: { select: { id: true, name: true, type: true } }, deliveries: { select: { channel: true, status: true, lastError: true, attempts: true } } } } },
  });
  const unread = await prisma.notificationDelivery.count({ where: { userId: user!.id, channel: "IN_APP", readAt: null } });
  return {
    unread,
    items: rows.map((d) => ({
      id: d.id,
      readAt: d.readAt,
      createdAt: d.createdAt,
      title: d.alertEvent.title,
      body: d.alertEvent.body,
      payload: d.alertEvent.payload,
      height: d.alertEvent.height,
      rule: d.alertEvent.rule,
      channels: d.alertEvent.deliveries.filter((x) => x.channel !== "IN_APP"),
    })),
    nextBefore: rows.length === q.limit ? rows.at(-1)!.createdAt.toISOString() : null,
  };
});

/** Mark read: specific ids, or all. */
export const POST = route({ auth: true }, async ({ req, user }) => {
  const b = await body(req, z.object({ ids: z.array(z.string().max(40)).max(200).optional(), all: z.boolean().optional() }));
  const r = await prisma.notificationDelivery.updateMany({
    where: { userId: user!.id, channel: "IN_APP", readAt: null, ...(b.all ? {} : { id: { in: b.ids ?? [] } }) },
    data: { readAt: new Date() },
  });
  return { updated: r.count };
});
