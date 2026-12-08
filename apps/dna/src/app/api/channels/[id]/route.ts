import { z } from "zod";
import { prisma, type Prisma } from "@radar/db";
import { ALERT_KINDS, checkWebhookUrl, rotateWebhookSecret, SEVERITIES, TELEGRAM_CHAT_RE } from "@radar/dna/server";
import { HttpError, ok, parseBody, route } from "@/lib/server/api";
import { ownChannel } from "@/lib/server/channels";

const Body = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  enabled: z.boolean().optional(),
  minSeverity: z.enum(SEVERITIES).optional(),
  kinds: z.array(z.enum(ALERT_KINDS as [string, ...string[]])).max(ALERT_KINDS.length).optional(),
  /** New webhook URL or Telegram chat id (email addresses cannot be changed: add a new channel). */
  target: z.string().trim().min(1).max(2000).optional(),
  rotateSecret: z.literal(true).optional(),
});

export const PATCH = route<{ id: string }>({ rpm: 30 }, async ({ req, params, ws }) => {
  const c = await ownChannel(params.id, ws.workspace.id);
  const b = await parseBody(req, Body);
  let config: Prisma.InputJsonValue | undefined;
  if (b.target !== undefined) {
    if (c.kind === "WEBHOOK") config = { url: await checkWebhookUrl(b.target) };
    else if (c.kind === "TELEGRAM") {
      if (!TELEGRAM_CHAT_RE.test(b.target)) throw new HttpError(400, "INVALID_TARGET", "Enter a numeric Telegram chat id (or @channelname).");
      config = { chatId: b.target };
    } else throw new HttpError(400, "IMMUTABLE_TARGET", "Email addresses cannot be changed. Add a new channel instead.");
  }
  await prisma.dnaChannel.update({
    where: { id: c.id },
    data: { name: b.name, enabled: b.enabled, minSeverity: b.minSeverity, kinds: b.kinds, ...(config ? { config, verifiedAt: null, lastError: null } : {}) },
  });
  const secret = b.rotateSecret && c.kind === "WEBHOOK" ? await rotateWebhookSecret(c.id) : null;
  return ok({ id: c.id, secret });
});

export const DELETE = route<{ id: string }>({ rpm: 30 }, async ({ params, ws }) => {
  const c = await ownChannel(params.id, ws.workspace.id);
  await prisma.dnaChannel.delete({ where: { id: c.id } });
  return ok({ deleted: true });
});
