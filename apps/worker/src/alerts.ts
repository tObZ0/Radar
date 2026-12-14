import { Prisma, prisma, type PrismaClient, type DeliveryChannel } from "@rune/db";
import { evaluateRule, checkWebhookUrl, signPayload } from "@rune/intel";
import type { Logger } from "pino";

/**
 * Evaluates every enabled rule over the blocks indexed since its cursor and
 * persists events + deliveries. Rules created mid-stream start at the height
 * they were created at (no retroactive flood).
 */
export async function runAlerts(log: Logger, db: PrismaClient = prisma): Promise<{ rules: number; events: number }> {
  const st = await db.indexerState.findUnique({ where: { id: "runes" } });
  if (!st) return { rules: 0, events: 0 };
  const tip = st.height;
  const rules = await db.alertRule.findMany({ where: { enabled: true }, include: { user: { select: { id: true, preferences: true } } } });
  let events = 0;
  for (const rule of rules) {
    const from = rule.cursorHeight ?? tip; // new rules: only future blocks
    if (from >= tip) {
      if (rule.cursorHeight === null) await db.alertRule.update({ where: { id: rule.id }, data: { cursorHeight: tip, lastEvaluatedAt: new Date() } });
      continue;
    }
    try {
      const fired = await evaluateRule(rule, from, tip, db);
      const cooled = rule.cooldownSec > 0 && rule.lastTriggeredAt && Date.now() - rule.lastTriggeredAt.getTime() < rule.cooldownSec * 1000;
      let created = 0;
      for (const ev of cooled ? [] : fired.slice(0, 50)) {
        try {
          const e = await db.alertEvent.create({ data: { ruleId: rule.id, dedupeKey: ev.dedupeKey, title: ev.title, body: ev.body, payload: ev.payload as Prisma.InputJsonValue, height: ev.height } });
          const channels = new Set<DeliveryChannel>(["IN_APP", ...(rule.channels as DeliveryChannel[])]);
          await db.notificationDelivery.createMany({
            data: [...channels].map((channel) => ({ alertEventId: e.id, userId: rule.userId, channel, status: channel === "IN_APP" ? ("DELIVERED" as const) : ("PENDING" as const), deliveredAt: channel === "IN_APP" ? new Date() : null })),
          });
          created++;
        } catch (e) {
          if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue; // duplicate
          throw e;
        }
      }
      events += created;
      await db.alertRule.update({
        where: { id: rule.id },
        data: { cursorHeight: tip, lastEvaluatedAt: new Date(), ...(created ? { lastTriggeredAt: new Date() } : {}) },
      });
    } catch (e) {
      log.error({ rule: rule.id, err: (e as Error).message }, "alert evaluation failed");
    }
  }
  return { rules: rules.length, events };
}

const MAX_ATTEMPTS = 6;

/** Delivers pending external notifications with exponential backoff (durable: state lives in PostgreSQL). */
export async function deliverPending(log: Logger, db: PrismaClient = prisma): Promise<number> {
  const pending = await db.notificationDelivery.findMany({
    where: { status: "PENDING", channel: { not: "IN_APP" } },
    include: { alertEvent: { include: { rule: { include: { user: { select: { preferences: true } } } } } } },
    take: 100,
    orderBy: { createdAt: "asc" },
  });
  let delivered = 0;
  for (const d of pending) {
    // backoff: 30s · 2^attempts since creation
    const due = d.createdAt.getTime() + (d.attempts === 0 ? 0 : 30_000 * 2 ** (d.attempts - 1));
    if (Date.now() < due) continue;
    const prefs = (d.alertEvent.rule.user.preferences ?? {}) as { webhookUrl?: string; telegramChatId?: string };
    const body = JSON.stringify({
      id: d.alertEvent.id,
      rule: { id: d.alertEvent.ruleId, name: d.alertEvent.rule.name, type: d.alertEvent.rule.type },
      title: d.alertEvent.title,
      body: d.alertEvent.body,
      evidence: d.alertEvent.payload,
      height: d.alertEvent.height,
      triggeredAt: d.alertEvent.triggeredAt,
    });
    try {
      if (d.channel === "WEBHOOK") {
        if (!prefs.webhookUrl) throw new Skip("No webhook URL configured in settings");
        const url = await checkWebhookUrl(prefs.webhookUrl, { allowInsecureLocal: process.env.NODE_ENV !== "production" });
        const secret = process.env.WEBHOOK_SIGNING_SECRET;
        const res = await fetch(url, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(10_000),
          headers: { "content-type": "application/json", "user-agent": "RuneIntelligence-Webhook/1", ...(secret ? { "x-rune-signature": signPayload(secret, body) } : {}) },
          body,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } else if (d.channel === "TELEGRAM") {
        const token = process.env.TELEGRAM_BOT_TOKEN;
        if (!token) throw new Skip("Telegram is not configured on this deployment (TELEGRAM_BOT_TOKEN)");
        if (!prefs.telegramChatId) throw new Skip("No Telegram chat id configured in settings");
        const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: "POST",
          signal: AbortSignal.timeout(10_000),
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: prefs.telegramChatId, text: `${d.alertEvent.title}\n${d.alertEvent.body}`, disable_web_page_preview: true }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } else {
        throw new Skip(`${d.channel} delivery is not configured on this deployment`);
      }
      await db.notificationDelivery.update({ where: { id: d.id }, data: { status: "DELIVERED", deliveredAt: new Date(), attempts: { increment: 1 }, lastError: null } });
      delivered++;
    } catch (e) {
      const skip = e instanceof Skip;
      const attempts = d.attempts + 1;
      await db.notificationDelivery.update({
        where: { id: d.id },
        data: { attempts, lastError: (e as Error).message.slice(0, 500), status: skip ? "SKIPPED" : attempts >= MAX_ATTEMPTS ? "FAILED" : "PENDING" },
      });
      if (!skip) log.warn({ delivery: d.id, channel: d.channel, attempts, err: (e as Error).message }, "delivery failed");
    }
  }
  return delivered;
}

class Skip extends Error {}
