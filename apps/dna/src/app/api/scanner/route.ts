import { z } from "zod";
import { prisma, type Prisma } from "@radar/db";
import type { DnaProfile } from "@radar/dna";
import { networkSlug, resolveNetwork } from "@radar/dna/server";
import { ok, parseQuery, route } from "@/lib/server/api";

const Q = z.object({
  network: z.string().default("all"),
  minScore: z.coerce.number().int().min(0).max(100).default(0),
  minEvaluated: z.coerce.number().int().min(0).default(3),
  confidence: z.enum(["any", "medium", "high"]).default("any"),
  label: z.string().optional(),
  token: z.string().optional(),
});

/**
 * Early Entry Scanner over every wallet profiled on this instance. It ranks
 * by the transparent Early Entry score; it does not scan the whole chain.
 * Free plans see live-network rows without scores (Pro feature); demo rows are open.
 */
export const GET = route({ rpm: 60 }, async ({ req, ws }) => {
  const q = parseQuery(req, Q);
  const where: Prisma.DnaProfileWhereInput = { earlyEvaluated: { gte: q.minEvaluated }, scoreEarlyEntry: { not: null, gte: q.minScore } };
  if (q.network !== "all") {
    const n = resolveNetwork(q.network);
    where.chainId = n?.chainId ?? -1;
  }
  if (q.label) where.labels = { has: q.label };
  const rows = await prisma.dnaProfile.findMany({ where, orderBy: [{ scoreEarlyEntry: "desc" }, { earlyHits: "desc" }], take: 200 });
  const pro = ws.workspace.plan === "PRO";
  const out = rows
    .map((r) => {
      const p = r.data as unknown as DnaProfile;
      const s = p.scores.earlyEntry;
      if (q.confidence !== "any" && !(s.confidence === "high" || (q.confidence === "medium" && s.confidence === "medium"))) return null;
      const entries = p.early.entries.filter((e) => e.early || e.hit).filter((e) => !q.token || e.token.address === q.token.toLowerCase() || e.token.symbol.toLowerCase() === q.token.toLowerCase());
      if (q.token && !entries.length) return null;
      const locked = !pro && r.dataMode !== "DEMO";
      return {
        network: networkSlug(r.chainId),
        address: r.address,
        dataMode: r.dataMode,
        locked,
        score: locked ? null : s.value,
        confidence: locked ? null : s.confidence,
        hits: locked ? null : p.early.hits,
        evaluated: p.early.evaluated,
        earlyEntries: locked ? null : p.early.earlyEntries,
        medianTokenAgeDays: locked ? null : p.early.medianTokenAgeDays,
        medianChange30d: locked ? null : p.early.medianChange30d,
        labels: p.classifications.map((c) => c.label),
        winRate: r.winRate,
        generatedAt: p.generatedAt,
        topEntries: locked ? [] : entries.sort((a, b) => (b.change30d ?? b.change7d ?? -9) - (a.change30d ?? a.change7d ?? -9)).slice(0, 4).map((e) => ({ symbol: e.token.symbol, token: e.token.address, hash: e.hash, timestamp: e.timestamp, ageDays: e.tokenAgeAtEntrySeconds === null ? null : e.tokenAgeAtEntrySeconds / 86400, change30d: e.change30d, change7d: e.change7d, early: e.early, hit: e.hit })),
      };
    })
    .filter(Boolean);
  // Tokens most often entered early across profiled wallets
  const tokenAgg = new Map<string, { symbol: string; token: string; network: string; wallets: Set<string>; hits: number }>();
  for (const r of rows) {
    if (!pro && r.dataMode !== "DEMO") continue;
    const p = r.data as unknown as DnaProfile;
    for (const e of p.early.entries.filter((x) => x.early)) {
      const k = `${r.chainId}:${e.token.address}`;
      const t = tokenAgg.get(k) ?? { symbol: e.token.symbol, token: e.token.address, network: networkSlug(r.chainId), wallets: new Set(), hits: 0 };
      t.wallets.add(r.address);
      if (e.hit) t.hits++;
      tokenAgg.set(k, t);
    }
  }
  const tokens = [...tokenAgg.values()].filter((t) => t.wallets.size >= 2).sort((a, b) => b.wallets.size - a.wallets.size).slice(0, 12).map((t) => ({ ...t, wallets: t.wallets.size }));
  return ok({ rows: out, tokens, universe: await prisma.dnaProfile.count(), pro });
});
