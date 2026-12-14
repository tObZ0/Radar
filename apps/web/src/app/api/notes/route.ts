import { z } from "zod";
import { prisma } from "@rune/db";
import { body, query, route } from "@/lib/server/api";
import { SUBJECT } from "@/lib/server/watch";



export const GET = route({ auth: true }, async ({ req, user }) => {
  const q = query(req, z.object({ subject: SUBJECT.optional() }));
  return { notes: await prisma.researchNote.findMany({ where: { userId: user!.id, ...(q.subject ? { subject: q.subject } : {}) }, orderBy: { updatedAt: "desc" }, take: 200 }) };
});

export const POST = route({ auth: true, rpm: 30 }, async ({ req, user }) => {
  const b = await body(req, z.object({ title: z.string().trim().min(1).max(140), body: z.string().max(20_000), subject: SUBJECT.nullable().optional() }));
  return { note: await prisma.researchNote.create({ data: { userId: user!.id, title: b.title, body: b.body, subject: b.subject ?? null } }) };
});
