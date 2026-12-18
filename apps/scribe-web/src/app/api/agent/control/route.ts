import { z } from "zod";
import { audit, agentState } from "@scribe/db";
import { route, body } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const POST = route(async ({ req, admin, ip }) => {
  const { action, reason } = await body(req, z.object({ action: z.enum(["pause", "resume"]), reason: z.string().max(200).optional() }));
  await agentState(prisma);
  const st = await prisma.agentState.update({ where: { id: 1 }, data: action === "pause" ? { paused: true, pausedReason: reason ?? `Paused by ${admin!.username}` } : { paused: false, pausedReason: null } });
  await audit(prisma, admin!.username, `agent.${action}`, null, { reason }, ip);
  return { paused: st.paused };
}, { admin: true });
