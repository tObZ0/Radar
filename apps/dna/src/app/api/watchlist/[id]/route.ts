import { z } from "zod";
import { prisma, type Prisma } from "@radar/db";
import { can, resolveNetwork } from "@radar/dna/server";
import { HttpError, ok, parseBody, route } from "@/lib/server/api";

const Thresholds = z
  .object({
    newToken: z.boolean(),
    largeTxUsd: z.number().min(0).max(1e9),
    disposalUsd: z.number().min(0).max(1e9),
    disposalShare: z.number().min(0.01).max(1),
    newCounterparty: z.boolean(),
    behaviorChange: z.boolean(),
    scoreDelta: z.number().int().min(1).max(100),
    accumulationBuys: z.number().int().min(0).max(50),
  })
  .partial();

const Body = z.object({ label: z.string().max(60).nullable().optional(), note: z.string().max(500).nullable().optional(), enabled: z.boolean().optional(), thresholds: Thresholds.optional() });

async function own(id: string, workspaceId: string) {
  const w = await prisma.dnaWatch.findFirst({ where: { id, workspaceId } });
  if (!w) throw new HttpError(404, "NOT_FOUND", "Watched wallet not found");
  return w;
}

export const PATCH = route<{ id: string }>({ rpm: 60 }, async ({ req, params, ws }) => {
  const w = await own(params.id, ws.workspace.id);
  const b = await parseBody(req, Body);
  if (b.thresholds && !can(ws.workspace.plan, "customAlerts", resolveNetwork(w.chainId))) throw new HttpError(402, "PLAN_REQUIRED", "Custom alert thresholds require Wallet DNA Pro.");
  await prisma.dnaWatch.update({ where: { id: w.id }, data: { label: b.label, note: b.note, enabled: b.enabled, thresholds: b.thresholds ? ({ ...(w.thresholds as object), ...b.thresholds } as Prisma.InputJsonValue) : undefined } });
  return ok({ id: w.id });
});

export const DELETE = route<{ id: string }>({ rpm: 60 }, async ({ params, ws }) => {
  const w = await own(params.id, ws.workspace.id);
  await prisma.dnaWatch.delete({ where: { id: w.id } });
  return ok({ deleted: true });
});
