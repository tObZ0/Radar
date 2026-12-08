import { z } from "zod";
import { prisma, type Prisma } from "@radar/db";
import { DEFAULT_THRESHOLDS } from "@radar/dna";
import { can, networkSlug } from "@radar/dna/server";
import { addressOr400, fail, networkOr404, ok, parseBody, route } from "@/lib/server/api";

export const GET = route({ rpm: 120 }, async ({ ws }) => {
  const watches = await prisma.dnaWatch.findMany({ where: { workspaceId: ws.workspace.id }, orderBy: { createdAt: "desc" }, include: { _count: { select: { alerts: { where: { readAt: null } } } } } });
  const profiles = await prisma.dnaProfile.findMany({
    where: { OR: watches.map((w) => ({ chainId: w.chainId, address: w.address })) },
    select: { chainId: true, address: true, labels: true, realizedPnlUsd: true, winRate: true, lastActiveAt: true, scoreEarlyEntry: true, scoreProfitability: true, scoreActivity: true, dataMode: true, updatedAt: true },
  });
  return ok({
    limit: ws.limits.watchlist,
    customThresholds: ws.limits.features.customAlerts,
    defaults: DEFAULT_THRESHOLDS,
    items: watches.map((w) => ({
      id: w.id,
      network: networkSlug(w.chainId),
      address: w.address,
      label: w.label,
      note: w.note,
      enabled: w.enabled,
      thresholds: { ...DEFAULT_THRESHOLDS, ...(w.thresholds as object) },
      customAllowed: can(ws.workspace.plan, "customAlerts", { demo: networkSlug(w.chainId) === "demo" }),
      lastCheckedAt: w.lastCheckedAt,
      lastError: w.lastError,
      unread: w._count.alerts,
      createdAt: w.createdAt,
      profile: profiles.find((p) => p.chainId === w.chainId && p.address === w.address) ?? null,
    })),
  });
});

const Body = z.object({ network: z.string(), address: z.string(), label: z.string().max(60).optional() });

export const POST = route({ rpm: 30 }, async ({ req, ws }) => {
  const b = await parseBody(req, Body);
  const n = networkOr404(b.network);
  const address = addressOr400(b.address);
  const count = await prisma.dnaWatch.count({ where: { workspaceId: ws.workspace.id } });
  if (count >= ws.limits.watchlist) return fail(402, "LIMIT_REACHED", `Your plan allows ${ws.limits.watchlist} watched wallets.`);
  const w = await prisma.dnaWatch.upsert({
    where: { workspaceId_chainId_address: { workspaceId: ws.workspace.id, chainId: n.chainId, address } },
    create: { workspaceId: ws.workspace.id, chainId: n.chainId, address, label: b.label, thresholds: {} as Prisma.InputJsonValue },
    update: { label: b.label ?? undefined },
  });
  return ok({ id: w.id });
});
