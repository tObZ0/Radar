import { z } from "zod";
import { audit, enqueueJob } from "@scribe/db";
import { route, body, query } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req }) => {
  const q = query(req, z.object({ status: z.enum(["PENDING", "RUNNING", "DONE", "FAILED", "CANCELLED"]).optional() }));
  return { jobs: await prisma.job.findMany({ where: q.status ? { status: q.status } : {}, orderBy: { createdAt: "desc" }, take: 50 }) };
}, { admin: true });

const Input = z.discriminatedUnion("type", [z.object({ type: z.literal("reindex_block"), height: z.number().int().min(0) }), z.object({ type: z.literal("sync_treasury") })]);
export const POST = route(async ({ req, admin, ip }) => {
  const input = await body(req, Input);
  const job = await enqueueJob(prisma, input.type, input.type === "reindex_block" ? { height: input.height } : {}, { createdBy: admin!.username, dedupeKey: `${input.type}:${input.type === "reindex_block" ? input.height : Math.floor(Date.now() / 60_000)}:manual` });
  await audit(prisma, admin!.username, "job.enqueue", input.type, input, ip);
  return { job, duplicate: job === null };
}, { admin: true });
