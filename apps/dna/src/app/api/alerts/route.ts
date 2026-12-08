import { z } from "zod";
import { prisma } from "@radar/db";
import { networkSlug } from "@radar/dna/server";
import { ok, parseBody, parseQuery, route } from "@/lib/server/api";

export const GET = route({ rpm: 240 }, async ({ req, ws }) => {
  const q = parseQuery(req, z.object({ kind: z.string().optional(), unread: z.enum(["0", "1"]).default("0"), take: z.coerce.number().int().min(1).max(200).default(100) }));
  const where = { workspaceId: ws.workspace.id, ...(q.kind ? { kind: q.kind } : {}), ...(q.unread === "1" ? { readAt: null } : {}) };
  const [items, unread] = await Promise.all([
    prisma.dnaAlert.findMany({ where, orderBy: { occurredAt: "desc" }, take: q.take, include: { watch: { select: { label: true } } } }),
    prisma.dnaAlert.count({ where: { workspaceId: ws.workspace.id, readAt: null } }),
  ]);
  return ok({ unread, items: items.map((a) => ({ id: a.id, kind: a.kind, title: a.title, body: a.body, severity: a.severity, txHash: a.txHash, token: a.token, occurredAt: a.occurredAt, createdAt: a.createdAt, readAt: a.readAt, network: networkSlug(a.chainId), address: a.address, watchLabel: a.watch.label })) });
});

export const POST = route({ rpm: 60 }, async ({ req, ws }) => {
  const b = await parseBody(req, z.object({ ids: z.array(z.string()).max(500).optional(), all: z.boolean().optional() }));
  const r = await prisma.dnaAlert.updateMany({ where: { workspaceId: ws.workspace.id, readAt: null, ...(b.all ? {} : { id: { in: b.ids ?? [] } }) }, data: { readAt: new Date() } });
  return ok({ updated: r.count });
});
