import { z } from "zod";
import { prisma } from "@radar/db";
import { consumeInvestigation, enqueueAnalysis, resolveInput } from "@radar/dna/server";
import { fail, networkOr404, ok, parseBody, route } from "@/lib/server/api";

const Body = z.object({ query: z.string().min(1).max(200), network: z.string().min(1).max(40), force: z.boolean().optional() });

/** Start an investigation. Counts against the daily plan limit only when a new analysis actually runs. */
export const POST = route({ rpm: 20 }, async ({ req, ws }) => {
  const body = await parseBody(req, Body);
  const r = await resolveInput(body.query);
  if (!r.ok) return fail(400, r.code, r.message);
  const network = networkOr404(body.network);
  const existing = await prisma.dnaProfile.findUnique({ where: { chainId_address: { chainId: network.chainId, address: r.address } }, select: { updatedAt: true } });
  const needsRun = body.force || !existing;
  if (needsRun && !network.demo) {
    const u = await consumeInvestigation(ws.workspace.id, ws.workspace.plan);
    if (!u.allowed) return fail(402, "LIMIT_REACHED", `Free plan limit reached: ${u.limit} live investigations per day. Cached profiles and the demo network remain available.`);
  }
  const job = await enqueueAnalysis(network, r.address, { workspaceId: ws.workspace.id, force: body.force });
  await prisma.dnaSearch.create({ data: { workspaceId: ws.workspace.id, chainId: network.chainId, address: r.address, query: r.ens ?? r.address } });
  return ok({ address: r.address, ens: r.ens ?? null, network: network.slug, ...job });
});

/** Analyses started here run after the response (see setInlineRunner); allow them to finish on serverless hosts. */
export const maxDuration = 300;
