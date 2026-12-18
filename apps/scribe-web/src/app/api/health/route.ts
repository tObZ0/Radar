import { prisma } from "@/lib/server/db";
import { route } from "@/lib/server/http";
import { agentStatus } from "@/lib/server/queries";

export const dynamic = "force-dynamic";
export const GET = route(async () => {
  const db = await prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
  const agent = db ? await agentStatus().catch(() => null) : null;
  return { ok: db, db, agent: agent ? { state: agent.state, indexedHeight: agent.indexedHeight, lastHeartbeat: agent.lastHeartbeat } : null };
});
