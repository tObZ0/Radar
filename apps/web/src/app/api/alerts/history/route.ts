import { z } from "zod";
import { prisma } from "@radar/db";
import { ok, parseQuery, route } from "@/lib/server/api";

export const dynamic = "force-dynamic";
const q = z.object({ rule: z.string().optional(), limit: z.coerce.number().int().min(1).max(100).default(50), cursor: z.string().optional() });

/** GET /api/alerts/history — fired alert events with per-channel delivery status. */
export const GET = route({ rpm: 120, auth: true }, async ({ req, session }) => {
  const f = parseQuery(req, q);
  const rows = await prisma.alertEvent.findMany({
    where: { rule: { userId: session!.userId }, ...(f.rule ? { ruleId: f.rule } : {}) },
    orderBy: [{ triggeredAt: "desc" }, { id: "desc" }],
    take: f.limit + 1,
    ...(f.cursor ? { cursor: { id: f.cursor }, skip: 1 } : {}),
    include: { rule: { select: { name: true, type: true, chainId: true } }, deliveries: { select: { channel: true, status: true, attempts: true, lastError: true, deliveredAt: true, readAt: true } } },
  });
  const page = rows.slice(0, f.limit);
  return ok(page, { cursor: rows.length > f.limit ? page.at(-1)!.id : null });
});
