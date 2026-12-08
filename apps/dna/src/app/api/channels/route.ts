import { z } from "zod";
import { ALERT_KINDS, ChannelInputError, createChannel, deliveryStatus, listChannels, sendEmailVerification, SEVERITIES } from "@radar/dna/server";
import { ok, parseBody, route } from "@/lib/server/api";

export const GET = route({ rpm: 120 }, async ({ ws }) => {
  return ok({
    items: await listChannels(ws.workspace.id),
    limits: { channels: ws.limits.channels, freeWebhooks: ws.limits.freeWebhooks, alertDelivery: ws.limits.features.alertDelivery },
    status: deliveryStatus(),
  });
});

const Body = z.object({
  kind: z.enum(["WEBHOOK", "TELEGRAM", "EMAIL"]),
  name: z.string().trim().max(60).default(""),
  target: z.string().trim().min(1).max(2000),
  minSeverity: z.enum(SEVERITIES).optional(),
  kinds: z.array(z.enum(ALERT_KINDS as [string, ...string[]])).max(ALERT_KINDS.length).optional(),
});

/**
 * Create a channel. For webhooks the signing secret is returned here once and
 * never again. Email channels are sent a verification code straight away.
 */
export const POST = route({ rpm: 20 }, async ({ req, ws }) => {
  const b = await parseBody(req, Body);
  const { channel, secret } = await createChannel(ws.workspace.id, b);
  let verification: { sent: boolean; error?: string } | null = null;
  if (channel.kind === "EMAIL") {
    try {
      await sendEmailVerification(channel);
      verification = { sent: true };
    } catch (e) {
      if (!(e instanceof ChannelInputError)) throw e;
      verification = { sent: false, error: e.message };
    }
  }
  return ok({ id: channel.id, secret, verification });
});
