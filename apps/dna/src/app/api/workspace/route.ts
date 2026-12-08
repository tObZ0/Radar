import { z } from "zod";
import { prisma, type Prisma } from "@radar/db";
import { aiConfigured, billingProvider, dnaConfig, networkSlug, usageToday } from "@radar/dna/server";
import { ok, parseBody, route } from "@/lib/server/api";
import { authStatus } from "@/lib/server/auth";

const Settings = z.object({ defaultNetwork: z.string().max(40).optional(), compactNumbers: z.boolean().optional(), showDemoInOverview: z.boolean().optional() });

export const GET = route({ rpm: 240 }, async ({ ws }) => {
  const [usage, searches, unread, sub] = await Promise.all([
    usageToday(ws.workspace.id),
    prisma.dnaSearch.findMany({ where: { workspaceId: ws.workspace.id }, orderBy: { createdAt: "desc" }, take: 40 }),
    prisma.dnaAlert.count({ where: { workspaceId: ws.workspace.id, readAt: null } }),
    prisma.dnaSubscription.findUnique({ where: { workspaceId: ws.workspace.id } }),
  ]);
  const seen = new Set<string>();
  const recent = searches
    .filter((s) => {
      const k = `${s.chainId}:${s.address}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 10)
    .map((s) => ({ network: networkSlug(s.chainId), address: s.address, query: s.query, at: s.createdAt }));
  const cfg = dnaConfig();
  return ok({
    id: ws.workspace.id,
    plan: ws.workspace.plan,
    account: ws.account,
    auth: authStatus(),
    limits: ws.limits,
    usage,
    settings: ws.workspace.settings,
    recent,
    unreadAlerts: unread,
    billing: {
      configured: Boolean(billingProvider()),
      // Status and period only; provider ids stay on the server.
      subscription: sub && sub.status !== "inactive" ? { plan: sub.plan, status: sub.status, currentPeriodEnd: sub.currentPeriodEnd, cancelAtPeriodEnd: sub.cancelAtPeriodEnd } : null,
      canManage: Boolean(sub?.stripeCustomerId),
    },
    system: { ai: aiConfigured(), jobMode: cfg.DNA_JOB_MODE, demo: cfg.DNA_DEMO_ENABLED, historyProvider: cfg.DNA_HISTORY_PROVIDER, alchemy: Boolean(cfg.ALCHEMY_API_KEY), etherscan: Boolean(cfg.ETHERSCAN_API_KEY), goldrush: Boolean(cfg.GOLDRUSH_API_KEY), moralis: Boolean(cfg.MORALIS_API_KEY), priceProvider: cfg.DNA_PRICE_PROVIDER, volumeProvider: cfg.DNA_PRICE_PROVIDER === "none" ? "none" : cfg.DNA_VOLUME_PROVIDER, watchIntervalMin: cfg.DNA_WATCH_INTERVAL_MIN },
  });
});

export const PATCH = route({ rpm: 30 }, async ({ req, ws }) => {
  const b = await parseBody(req, Settings);
  await prisma.dnaWorkspace.update({ where: { id: ws.workspace.id }, data: { settings: { ...(ws.workspace.settings as object), ...b } as Prisma.InputJsonValue } });
  return ok({ saved: true });
});

/** Clear recent searches. */
export const DELETE = route({ rpm: 30 }, async ({ ws }) => {
  await prisma.dnaSearch.deleteMany({ where: { workspaceId: ws.workspace.id } });
  return ok({ cleared: true });
});
