import { z } from "zod";
import { route, query } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";

export const dynamic = "force-dynamic";
/** Events the detectors produced, including ROUTINE ones the agent chose not to write about. */
export const GET = route(async ({ req }) => {
  const q = query(req, z.object({ status: z.enum(["DETECTED", "ANALYZING", "OBSERVED", "ROUTINE", "FAILED"]).optional(), limit: z.coerce.number().int().min(1).max(100).default(30) }));
  const events = await prisma.detectedEvent.findMany({ where: q.status ? { status: q.status } : {}, orderBy: { createdAt: "desc" }, take: q.limit });
  return { events };
});
