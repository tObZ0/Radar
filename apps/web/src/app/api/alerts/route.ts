import { z } from "zod";
import { alertParamSchemas, ALERT_TYPES } from "@radar/core";
import { prisma } from "@radar/db";
import { HttpError, ok, parseBody, route } from "@/lib/server/api";
import { addressParam, chainParam } from "@/lib/server/validators";
import { limitsFor } from "@/lib/server/limits";

export const dynamic = "force-dynamic";

export const alertBody = z
  .object({
    name: z.string().trim().min(1).max(80),
    type: z.enum(ALERT_TYPES as [string, ...string[]]),
    chain: chainParam,
    target: addressParam,
    params: z.record(z.unknown()).default({}),
    cooldownSec: z.number().int().min(0).max(86_400).default(300),
    enabled: z.boolean().default(true),
  })
  .transform((b, ctx) => {
    const schema = alertParamSchemas[b.type as keyof typeof alertParamSchemas];
    const r = schema.safeParse(b.params);
    if (!r.success) {
      for (const i of r.error.issues) ctx.addIssue({ ...i, path: ["params", ...i.path] });
      return z.NEVER;
    }
    return { ...b, params: r.data as Record<string, unknown> };
  });

/** GET /api/alerts — user's alert rules with last event. */
export const GET = route({ rpm: 120, auth: true }, async ({ session }) => {
  const rules = await prisma.alertRule.findMany({
    where: { userId: session!.userId },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { events: true } }, events: { orderBy: { triggeredAt: "desc" }, take: 1 } },
  });
  return ok(rules);
});

/** POST /api/alerts — create a rule. Params validated per type. */
export const POST = route({ rpm: 30, auth: true }, async ({ req, session }) => {
  const b = await parseBody(req, alertBody);
  if ((await prisma.alertRule.count({ where: { userId: session!.userId } })) >= limitsFor(session!.userId).alertRules) throw new HttpError(403, "LIMIT_REACHED", "Alert rule limit reached");
  const rule = await prisma.alertRule.create({
    data: { userId: session!.userId, name: b.name, type: b.type as never, chainId: b.chain.id, target: b.target.toLowerCase(), params: b.params as object, cooldownSec: b.cooldownSec, enabled: b.enabled },
  });
  return ok(rule);
});
