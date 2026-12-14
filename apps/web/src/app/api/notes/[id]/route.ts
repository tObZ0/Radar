import { z } from "zod";
import { prisma } from "@rune/db";
import { body, HttpError, route } from "@/lib/server/api";

async function own(id: string, userId: string) {
  if (!(await prisma.researchNote.findFirst({ where: { id, userId } }))) throw new HttpError(404, "Note not found", "NOT_FOUND");
}

export const PATCH = route<{ id: string }>({ auth: true }, async ({ req, user, params }) => {
  await own(params.id, user!.id);
  const b = await body(req, z.object({ title: z.string().trim().min(1).max(140).optional(), body: z.string().max(20_000).optional() }));
  return { note: await prisma.researchNote.update({ where: { id: params.id }, data: b }) };
});

export const DELETE = route<{ id: string }>({ auth: true }, async ({ user, params }) => {
  await own(params.id, user!.id);
  await prisma.researchNote.delete({ where: { id: params.id } });
  return { ok: true };
});
