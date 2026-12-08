import { prisma } from "@radar/db";
import { STAGES } from "@radar/dna/server";
import { HttpError, ok, route } from "@/lib/server/api";

export const GET = route<{ id: string }>({ rpm: 600 }, async ({ params }) => {
  if (!/^[a-z0-9]{20,40}$/.test(params.id)) throw new HttpError(400, "INVALID_ID", "Invalid analysis id");
  const j = await prisma.dnaAnalysis.findUnique({ where: { id: params.id } });
  if (!j) throw new HttpError(404, "NOT_FOUND", "Analysis not found");
  return ok({ id: j.id, status: j.status, stage: j.stage, progress: j.progress, detail: j.detail, error: j.error, errorCode: j.errorCode, createdAt: j.createdAt, finishedAt: j.finishedAt, stages: STAGES.map(([key, progress, label]) => ({ key, progress, label })) });
});
