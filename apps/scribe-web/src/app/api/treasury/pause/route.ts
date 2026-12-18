import { z } from "zod";
import { audit } from "@scribe/db";
import { route, body } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";

export const dynamic = "force-dynamic";
/** Emergency stop: the signing service re-reads this flag before every signature. */
export const POST = route(async ({ req, admin, ip }) => {
  const { paused, reason } = await body(req, z.object({ paused: z.boolean(), reason: z.string().max(300).optional() }));
  await prisma.treasuryPolicy.upsert({ where: { id: 1 }, create: { id: 1, emergencyPaused: paused, updatedBy: admin!.username }, update: { emergencyPaused: paused, updatedBy: admin!.username } });
  await audit(prisma, admin!.username, paused ? "treasury.emergency_pause" : "treasury.emergency_resume", null, { reason }, ip);
  return { paused };
}, { admin: true });
