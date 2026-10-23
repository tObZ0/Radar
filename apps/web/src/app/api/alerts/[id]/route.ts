import { z } from "zod";
import { alertParamSchemas } from "@radar/core";
import { prisma } from "@radar/db";
import { HttpError, ok, parseBody, route } from "@/lib/server/api";

export const dynamic = "force-dynamic";
const patch = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  params: z.record(z.unknown()).optional(),
  cooldownSec: z.number().int().min(0).max(86_400).optional(),
  enabled: z.boolean().optional(),
});

async function own(id: string, userId: string) {
  const r = await prisma.alertRule.findFirst({ where: { id, userId } });
  if (!r) throw new HttpError(404, "NOT_FOUND", "Alert rule not found");
  return r;
}

/** PATCH /api/alerts/:id — edit; changing params resets evaluation state. */
export const PATCH = route<{ id: string }>({ rpm: 60, auth: true }, async ({ req, params, session }) => {
  const rule = await own(params.id, session!.userId);
  const b = await parseBody(req, patch);
  let p: object | undefined;
  if (b.params) p = alertParamSchemas[rule.type].parse(b.params) as object;
  return ok(await prisma.alertRule.update({ where: { id: rule.id }, data: { name: b.name, cooldownSec: b.cooldownSec, enabled: b.enabled, ...(p ? { params: p, state: {} } : {}) } }));
});

/** DELETE /api/alerts/:id */
export const DELETE = route<{ id: string }>({ rpm: 30, auth: true }, async ({ params, session }) => {
  await own(params.id, session!.userId);
  await prisma.alertRule.delete({ where: { id: params.id } });
  return ok({ deleted: true });
});
