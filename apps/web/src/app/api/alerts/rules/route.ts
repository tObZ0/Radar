import { prisma } from "@rune/db";
import { ALERT_DESCRIPTIONS, ALERT_TARGET } from "@rune/intel";
import { body, route } from "@/lib/server/api";
import { RuleInput, normalizeRule } from "@/lib/server/alerts";

export const GET = route({ auth: true }, async ({ user }) => {
  const rules = await prisma.alertRule.findMany({ where: { userId: user!.id }, orderBy: { createdAt: "desc" }, include: { _count: { select: { events: true } } } });
  return { rules, types: Object.entries(ALERT_DESCRIPTIONS).map(([type, description]) => ({ type, description, target: ALERT_TARGET[type as keyof typeof ALERT_TARGET] })) };
});

export const POST = route({ auth: true, rpm: 30 }, async ({ req, user }) => {
  const count = await prisma.alertRule.count({ where: { userId: user!.id } });
  if (count >= 100) return Response.json({ error: "LIMIT", message: "At most 100 alert rules per account" }, { status: 400 });
  const r = await normalizeRule(await body(req, RuleInput));
  // cursorHeight null: the worker starts the rule at the current tip, so it never back-fires on history.
  return { rule: await prisma.alertRule.create({ data: { ...r, userId: user!.id } }) };
});
