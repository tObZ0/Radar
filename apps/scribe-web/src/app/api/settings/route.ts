import { z } from "zod";
import { audit, setSetting } from "@scribe/db";
import { route, body } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";
import { aiSettings } from "@/lib/server/providers";
import { integrations } from "@/lib/server/integrations";

export const dynamic = "force-dynamic";
export const GET = route(async () => ({ ai: await aiSettings(), integrations: await integrations() }), { admin: true });

const Ai = z.object({ model: z.string().regex(/^claude-[a-z0-9.-]+$/).max(60), effort: z.enum(["low", "medium", "high", "xhigh", "max"]), chatEnabled: z.boolean(), chatRequiresAdmin: z.boolean() }).partial().strict();

export const PATCH = route(async ({ req, admin, ip }) => {
  const { ai } = await body(req, z.object({ ai: Ai }).strict());
  const next = { ...(await aiSettings()), ...ai };
  await setSetting(prisma, "ai", next, admin!.username);
  await audit(prisma, admin!.username, "settings.ai", null, ai, ip);
  return { ai: next };
}, { admin: true });
