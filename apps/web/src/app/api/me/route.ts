import { z } from "zod";
import { prisma } from "@rune/db";
import { checkWebhookUrl } from "@rune/intel";
import { body, HttpError, route } from "@/lib/server/api";
import { WIDGET_IDS } from "@/lib/widgets";

export const dynamic = "force-dynamic";

export const GET = route({}, async ({ user }) => {
  if (!user) return { user: null };
  const u = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { id: true, email: true, displayName: true, preferences: true, createdAt: true } });
  return { user: u };
});

const Prefs = z.object({
  displayName: z.string().trim().max(60).nullable().optional(),
  dashboard: z.object({ widgets: z.array(z.enum(WIDGET_IDS)).max(WIDGET_IDS.length) }).optional(),
  webhookUrl: z.string().trim().max(500).nullable().optional(),
  telegramChatId: z.string().trim().regex(/^-?\d{1,20}$|^@[A-Za-z0-9_]{5,32}$/, "a numeric chat id or @channel").nullable().optional(),
});

export const PATCH = route({ auth: true, rpm: 30 }, async ({ req, user }) => {
  const p = await body(req, Prefs);
  if (p.webhookUrl) {
    try {
      await checkWebhookUrl(p.webhookUrl, { allowInsecureLocal: process.env.NODE_ENV !== "production" });
    } catch (e) {
      throw new HttpError(400, `Webhook URL rejected: ${(e as Error).message}`, "INVALID_INPUT");
    }
  }
  const cur = await prisma.user.findUniqueOrThrow({ where: { id: user!.id }, select: { preferences: true } });
  const prefs = { ...((cur.preferences ?? {}) as Record<string, unknown>) };
  for (const k of ["dashboard", "webhookUrl", "telegramChatId"] as const) if (p[k] !== undefined) prefs[k] = p[k];
  const u = await prisma.user.update({
    where: { id: user!.id },
    data: { preferences: prefs as object, ...(p.displayName !== undefined ? { displayName: p.displayName } : {}) },
    select: { id: true, email: true, displayName: true, preferences: true },
  });
  return { user: u };
});
