import { route } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";
import { agentStatus } from "@/lib/server/queries";

export const dynamic = "force-dynamic";
export const GET = route(async ({ admin }) => {
  const [state, jobs, events, posts] = await Promise.all([
    agentStatus(),
    prisma.job.groupBy({ by: ["status"], _count: true }),
    prisma.detectedEvent.groupBy({ by: ["status"], _count: true }),
    prisma.post.groupBy({ by: ["status"], _count: true }),
  ]);
  const logs = admin ? await prisma.agentLog.findMany({ orderBy: { createdAt: "desc" }, take: 100 }) : null;
  return { state, jobs, events, posts, logs };
});
