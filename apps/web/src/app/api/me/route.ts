import { z } from "zod";
import { prisma } from "@radar/db";
import { ok, parseBody, route } from "@/lib/server/api";

export const dynamic = "force-dynamic";
export const preferencesSchema = z.object({
  inApp: z.boolean().optional(),
  webhookUrl: z.union([z.string().url().startsWith("https://", "Webhook must use https"), z.literal("")]).optional(),
  defaultChain: z.string().max(40).optional(),
  theme: z.enum(["dark", "light", "system"]).optional(),
  whaleMinUsd: z.number().nonnegative().max(1e12).optional(),
});

/** GET /api/me — profile, preferences, linked wallets and active sessions. */
export const GET = route({ rpm: 120, auth: true }, async ({ session }) => {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: session!.userId },
    include: { wallets: true, sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } }, select: { id: true, createdAt: true, expiresAt: true, userAgent: true } } },
  });
  return ok({ id: user.id, address: session!.address, createdAt: user.createdAt, preferences: user.preferences, wallets: user.wallets, sessions: user.sessions.map((s) => ({ ...s, current: s.id === session!.sessionId })) });
});

/** PATCH /api/me — merge preferences. */
export const PATCH = route({ rpm: 30, auth: true }, async ({ req, session }) => {
  const prefs = await parseBody(req, preferencesSchema);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: session!.userId } });
  const merged = { ...(user.preferences as object), ...prefs };
  return ok((await prisma.user.update({ where: { id: user.id }, data: { preferences: merged } })).preferences);
});
