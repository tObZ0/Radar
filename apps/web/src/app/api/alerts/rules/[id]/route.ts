import { z } from "zod";
import { prisma } from "@rune/db";
import { body, HttpError, route } from "@/lib/server/api";
import { RuleInput, normalizeRule } from "@/lib/server/alerts";

async function own(id: string, userId: string) {
  const r = await prisma.alertRule.findFirst({ where: { id, userId } });
  if (!r) throw new HttpError(404, "Alert rule not found", "NOT_FOUND");
  return r;
}

export const PATCH = route<{ id: string }>({ auth: true }, async ({ req, user, params }) => {
  const cur = await own(params.id, user!.id);
  const raw = await body(req, z.object({ enabled: z.boolean().optional() }).passthrough());
  const keys = Object.keys(raw).filter((k) => k !== "enabled");
  if (!keys.length) return { rule: await prisma.alertRule.update({ where: { id: cur.id }, data: { enabled: raw.enabled ?? cur.enabled } }) };
  const r = await normalizeRule(RuleInput.parse({ name: cur.name, type: cur.type, target: cur.target, params: cur.params, channels: cur.channels, cooldownSec: cur.cooldownSec, ...raw }));
  return { rule: await prisma.alertRule.update({ where: { id: cur.id }, data: { ...r, enabled: raw.enabled ?? cur.enabled } }) };
});

export const DELETE = route<{ id: string }>({ auth: true }, async ({ user, params }) => {
  await own(params.id, user!.id);
  await prisma.alertRule.delete({ where: { id: params.id } });
  return { ok: true };
});
