import { z } from "zod";
import { route, query } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req }) => {
  const q = query(req, z.object({ status: z.enum(["PENDING_REVIEW", "APPROVED", "PUBLISHING", "PUBLISHED", "REJECTED", "FAILED"]).optional() }));
  return { posts: await prisma.post.findMany({ where: q.status ? { status: q.status } : {}, orderBy: { createdAt: "desc" }, take: 50, include: { observation: { select: { id: true, title: true, evidence: true } } } }) };
}, { admin: true });
