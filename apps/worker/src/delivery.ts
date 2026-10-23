import type { PrismaClient } from "@radar/db";
import { z } from "zod";

export const preferencesSchema = z.object({
  inApp: z.boolean().default(true),
  webhookUrl: z.string().url().startsWith("https://").optional().or(z.literal("")),
  defaultChain: z.string().optional(),
  theme: z.enum(["dark", "light", "system"]).optional(),
});

/**
 * Create delivery records for a fired alert. In-app delivery is complete once
 * the row is persisted to the user's inbox. Webhook deliveries start PENDING
 * and are only marked DELIVERED after the endpoint returns 2xx.
 */
export async function createDeliveries(db: PrismaClient, alertEventId: string, userId: string): Promise<{ webhookDeliveryId?: string }> {
  const user = await db.user.findUnique({ where: { id: userId } });
  const prefs = preferencesSchema.safeParse(user?.preferences ?? {});
  const p = prefs.success ? prefs.data : { inApp: true };
  if (p.inApp !== false) {
    await db.notificationDelivery.upsert({
      where: { alertEventId_channel: { alertEventId, channel: "IN_APP" } },
      create: { alertEventId, userId, channel: "IN_APP", status: "DELIVERED", attempts: 1, deliveredAt: new Date() },
      update: {},
    });
  }
  if (p.webhookUrl) {
    const d = await db.notificationDelivery.upsert({
      where: { alertEventId_channel: { alertEventId, channel: "WEBHOOK" } },
      create: { alertEventId, userId, channel: "WEBHOOK", status: "PENDING" },
      update: {},
    });
    if (d.status === "PENDING") return { webhookDeliveryId: d.id };
  }
  return {};
}

/** One webhook attempt. Throws on failure so the queue retries with backoff. */
export async function attemptWebhook(db: PrismaClient, deliveryId: string, finalAttempt: boolean, fetchImpl: typeof fetch = fetch) {
  const d = await db.notificationDelivery.findUnique({ where: { id: deliveryId }, include: { alertEvent: { include: { rule: true } } } });
  if (!d || d.status === "DELIVERED") return;
  const user = await db.user.findUnique({ where: { id: d.userId } });
  const prefs = preferencesSchema.safeParse(user?.preferences ?? {});
  const url = prefs.success ? prefs.data.webhookUrl : undefined;
  if (!url) {
    await db.notificationDelivery.update({ where: { id: d.id }, data: { status: "FAILED", lastError: "Webhook URL no longer configured" } });
    return;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8_000);
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      signal: ctrl.signal,
      headers: { "content-type": "application/json", "user-agent": "RADAR-Alerts/1.0" },
      body: JSON.stringify({
        id: d.alertEvent.id,
        rule: { id: d.alertEvent.rule.id, name: d.alertEvent.rule.name, type: d.alertEvent.rule.type, chainId: d.alertEvent.rule.chainId },
        title: d.alertEvent.title,
        body: d.alertEvent.body,
        payload: d.alertEvent.payload,
        triggeredAt: d.alertEvent.triggeredAt,
      }),
    });
    if (!res.ok) throw new Error(`Webhook returned HTTP ${res.status}`);
    await db.notificationDelivery.update({ where: { id: d.id }, data: { status: "DELIVERED", deliveredAt: new Date(), attempts: { increment: 1 }, lastError: null } });
  } catch (e) {
    const msg = (e as Error).name === "AbortError" ? "Webhook timed out" : (e as Error).message;
    await db.notificationDelivery.update({ where: { id: d.id }, data: { attempts: { increment: 1 }, lastError: msg.slice(0, 300), status: finalAttempt ? "FAILED" : "PENDING" } });
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
