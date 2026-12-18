import { z } from "zod";
import { route, query } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req }) => {
  const q = query(req, z.object({ limit: z.coerce.number().int().min(1).max(100).default(20), before: z.string().datetime().optional(), type: z.string().max(40).optional() }));
  const items = await prisma.observation.findMany({ where: { ...(q.before ? { createdAt: { lt: new Date(q.before) } } : {}), ...(q.type ? { type: q.type } : {}) }, orderBy: { createdAt: "desc" }, take: q.limit });
  return { observations: items };
});
