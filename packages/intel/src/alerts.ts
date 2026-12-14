/**
 * Alert rules: parameter schemas (shared with the API for validation) and a
 * block-cursor evaluator. Each rule remembers the last indexed height it
 * evaluated, so every block range is evaluated exactly once per rule, and
 * events are de-duplicated by (rule, dedupeKey).
 */
import { z } from "zod";
import { Prisma, prisma, type AlertRule, type AlertType } from "@rune/db";
import { formatAmount, parseRuneId } from "@rune/protocol";
import type { DB } from "./queries";
import { concentration, ratio } from "./stats";

const runeId = z.string().refine((s) => parseRuneId(s) !== null, "must be a rune id like 840000:3");
const share = z.coerce.number().min(0).max(1);

export const ALERT_PARAMS = {
  WALLET_ACTIVITY: z.object({ direction: z.enum(["any", "in", "out"]).default("any"), runeId: runeId.optional(), minShare: share.default(0) }),
  WHALE_TRANSFER: z.object({ minShare: share.default(0.01) }),
  NEW_ETCHING: z.object({ nameContains: z.string().max(28).optional(), mintableOnly: z.boolean().default(false), minPremineShare: share.default(0) }),
  CONCENTRATION_CHANGE: z.object({ deltaPp: z.coerce.number().min(0.1).max(100).default(5), windowBlocks: z.coerce.number().int().min(6).max(4032).default(144) }),
  VOLUME_SPIKE: z.object({ multiple: z.coerce.number().min(1.5).max(100).default(3), windowBlocks: z.coerce.number().int().min(1).max(144).default(6), baselineBlocks: z.coerce.number().int().min(12).max(4032).default(288), minTxs: z.coerce.number().int().min(1).default(5) }),
  WALLET_DISTRIBUTING: z.object({ minShed: share.default(0.25), windowBlocks: z.coerce.number().int().min(1).max(4032).default(432), runeId: runeId.optional() }),
} satisfies Record<AlertType, z.ZodTypeAny>;

/** Which `target` each type needs. */
export const ALERT_TARGET: Record<AlertType, "address" | "rune" | "rune?" | "none"> = {
  WALLET_ACTIVITY: "address",
  WHALE_TRANSFER: "rune?",
  NEW_ETCHING: "none",
  CONCENTRATION_CHANGE: "rune",
  VOLUME_SPIKE: "rune?",
  WALLET_DISTRIBUTING: "address",
};

export const ALERT_DESCRIPTIONS: Record<AlertType, string> = {
  WALLET_ACTIVITY: "A watched wallet receives (buys/mints) or sends a rune",
  WHALE_TRANSFER: "A single transaction moves at least a share of a rune's circulating supply",
  NEW_ETCHING: "A new rune is etched (optionally filtered)",
  CONCENTRATION_CHANGE: "Top-10 holder share of a rune moves by at least N percentage points",
  VOLUME_SPIKE: "Rune transaction count over a short window is a multiple of its baseline rate",
  WALLET_DISTRIBUTING: "A watched wallet's net outflow reaches a share of its position",
};

export interface FiredEvent {
  dedupeKey: string;
  title: string;
  body: string;
  payload: Record<string, unknown>;
  height: number;
}

const B = (d: Prisma.Decimal | null | undefined) => (d ? BigInt(d.toFixed(0)) : 0n);
const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
const short = (a: string) => (a.length > 20 ? `${a.slice(0, 10)}…${a.slice(-6)}` : a);

/** Evaluates one rule over (from, to]. Pure read; returns events to persist. */
export async function evaluateRule(rule: Pick<AlertRule, "id" | "type" | "target" | "params" | "state">, from: number, to: number, db: DB = prisma): Promise<FiredEvent[]> {
  if (to <= from) return [];
  const out: FiredEvent[] = [];
  switch (rule.type) {
    case "WALLET_ACTIVITY": {
      const p = ALERT_PARAMS.WALLET_ACTIVITY.parse(rule.params);
      const ds = await db.addressDelta.findMany({
        where: { owner: rule.target!, height: { gt: from, lte: to }, ...(p.runeId ? { runeId: p.runeId } : {}), ...(p.direction === "in" ? { delta: { gt: 0 } } : p.direction === "out" ? { delta: { lt: 0 } } : {}) },
        orderBy: { height: "asc" },
        take: 500,
      });
      const runes = await runeMap(db, ds.map((d) => d.runeId));
      for (const d of ds) {
        const r = runes.get(d.runeId);
        if (!r) continue;
        const delta = B(d.delta);
        const abs = delta < 0n ? -delta : delta;
        const sh = ratio(abs, B(r.minted) - B(r.burned));
        if (sh < p.minShare) continue;
        const tx = await db.runeTx.findUnique({ where: { txid_runeId: { txid: d.txid, runeId: d.runeId } } });
        const verb = delta > 0n ? (tx?.isMint ? "minted" : tx?.isEtching ? "etched" : "received") : "sent";
        out.push({
          dedupeKey: `tx:${d.txid}:${d.runeId}`,
          title: `${short(d.owner)} ${verb} ${r.spacedName}`,
          body: `${formatAmount(abs, r.divisibility)} ${r.symbol ?? ""} (${pct(sh)} of supply) in block ${d.height}`.trim(),
          payload: { txid: d.txid, runeId: d.runeId, owner: d.owner, delta: delta.toString(), share: sh, height: d.height },
          height: d.height,
        });
      }
      break;
    }
    case "WHALE_TRANSFER": {
      const p = ALERT_PARAMS.WHALE_TRANSFER.parse(rule.params);
      const rows = await db.$queryRaw<{ txid: string; runeId: string; moved: Prisma.Decimal; height: number; circ: Prisma.Decimal; spacedName: string; divisibility: number; symbol: string | null }[]>`
        SELECT t.txid, t."runeId", t.moved, t.height, (r.minted - r.burned) AS circ, r."spacedName", r.divisibility, r.symbol
        FROM "RuneTx" t JOIN "Rune" r ON r.id = t."runeId"
        WHERE t.height > ${from} AND t.height <= ${to} AND NOT t."isMint" AND NOT t."isEtching" AND t.senders > 0 AND t.moved > 0
          ${rule.target ? Prisma.sql`AND t."runeId" = ${rule.target}` : Prisma.empty}
          AND t.moved >= (r.minted - r.burned) * ${p.minShare}
        ORDER BY t.height LIMIT 200`;
      for (const r of rows) {
        const sh = ratio(B(r.moved), B(r.circ));
        out.push({
          dedupeKey: `tx:${r.txid}:${r.runeId}`,
          title: `Large ${r.spacedName} transfer: ${pct(sh)} of supply`,
          body: `${formatAmount(B(r.moved), r.divisibility)} ${r.symbol ?? ""} moved in block ${r.height}`.trim(),
          payload: { txid: r.txid, runeId: r.runeId, moved: r.moved.toFixed(0), share: sh, height: r.height },
          height: r.height,
        });
      }
      break;
    }
    case "NEW_ETCHING": {
      const p = ALERT_PARAMS.NEW_ETCHING.parse(rule.params);
      const where: Prisma.RuneWhereInput = { block: { gt: from, lte: to } };
      if (p.nameContains) where.name = { contains: p.nameContains.toUpperCase().replace(/[^A-Z]/g, "") };
      if (p.mintableOnly) where.mintable = true;
      for (const r of await db.rune.findMany({ where, orderBy: [{ block: "asc" }, { txIndex: "asc" }], take: 200 })) {
        const max = B(r.maxSupply);
        if (p.minPremineShare > 0 && (max === 0n || ratio(B(r.premine), max) < p.minPremineShare)) continue;
        out.push({
          dedupeKey: `rune:${r.id}`,
          title: `New rune etched: ${r.spacedName}`,
          body: `${r.id} · supply ${formatAmount(max, r.divisibility)}${r.mintable ? " · open mint" : ""}`,
          payload: { runeId: r.id, txid: r.etchingTx, height: r.block, commitFunder: r.commitFunder },
          height: r.block,
        });
      }
      break;
    }
    case "CONCENTRATION_CHANGE": {
      const p = ALERT_PARAMS.CONCENTRATION_CHANGE.parse(rule.params);
      const latest = await db.holderSnapshot.findFirst({ where: { runeId: rule.target!, height: { gt: from, lte: to } }, orderBy: { height: "desc" } });
      if (!latest) break;
      const base = await db.holderSnapshot.findFirst({ where: { runeId: rule.target!, height: { lte: latest.height - p.windowBlocks } }, orderBy: { height: "desc" } });
      if (!base) break;
      const change = (latest.top10Share - base.top10Share) * 100;
      if (Math.abs(change) < p.deltaPp) break;
      const r = (await runeMap(db, [rule.target!])).get(rule.target!);
      out.push({
        dedupeKey: `snap:${latest.height}`,
        title: `${r?.spacedName ?? rule.target} top-10 share ${change > 0 ? "rose" : "fell"} ${Math.abs(change).toFixed(1)}pp`,
        body: `${pct(base.top10Share)} at block ${base.height} → ${pct(latest.top10Share)} at block ${latest.height}; holders ${base.holders} → ${latest.holders}`,
        payload: { runeId: rule.target, from: { height: base.height, top10Share: base.top10Share, holders: base.holders }, to: { height: latest.height, top10Share: latest.top10Share, holders: latest.holders } },
        height: latest.height,
      });
      break;
    }
    case "VOLUME_SPIKE": {
      const p = ALERT_PARAMS.VOLUME_SPIKE.parse(rule.params);
      const winFrom = to - p.windowBlocks;
      const baseFrom = winFrom - p.baselineBlocks;
      const rows = await db.$queryRaw<{ runeId: string; recent: number; base: number }[]>`
        SELECT "runeId", count(*) FILTER (WHERE height > ${winFrom})::int AS recent, count(*) FILTER (WHERE height <= ${winFrom})::int AS base
        FROM "RuneTx" WHERE height > ${baseFrom} AND height <= ${to} ${rule.target ? Prisma.sql`AND "runeId" = ${rule.target}` : Prisma.empty}
        GROUP BY "runeId" HAVING count(*) FILTER (WHERE height > ${winFrom}) >= ${p.minTxs}`;
      const firstIndexed = (await db.block.findFirst({ orderBy: { height: "asc" }, select: { height: true } }))?.height ?? to;
      const baseSpan = Math.min(p.baselineBlocks, winFrom - firstIndexed + 1);
      if (baseSpan < p.windowBlocks * 2) break; // not enough history for a baseline
      const runes = await runeMap(db, rows.map((r) => r.runeId));
      for (const r of rows) {
        const expected = (r.base / baseSpan) * p.windowBlocks;
        const multiple = expected > 0 ? r.recent / expected : Infinity;
        const rune = runes.get(r.runeId);
        if (!rune || rune.block > baseFrom) continue; // brand-new runes have no baseline
        if (multiple < p.multiple) continue;
        out.push({
          dedupeKey: `spike:${r.runeId}:${Math.floor(to / p.windowBlocks)}`,
          title: `Activity spike in ${rune.spacedName}: ${Number.isFinite(multiple) ? multiple.toFixed(1) + "×" : "from zero"}`,
          body: `${r.recent} txs in the last ${p.windowBlocks} blocks vs ${expected.toFixed(1)} expected from the prior ${baseSpan} blocks`,
          payload: { runeId: r.runeId, recent: r.recent, expected, multiple: Number.isFinite(multiple) ? multiple : null, window: [winFrom + 1, to] },
          height: to,
        });
      }
      break;
    }
    case "WALLET_DISTRIBUTING": {
      const p = ALERT_PARAMS.WALLET_DISTRIBUTING.parse(rule.params);
      const winFrom = to - p.windowBlocks;
      const rows = await db.$queryRaw<{ runeId: string; outflow: Prisma.Decimal; inflow: Prisma.Decimal; txs: string[] }[]>`
        SELECT "runeId", -sum(delta) FILTER (WHERE delta < 0) AS outflow, COALESCE(sum(delta) FILTER (WHERE delta > 0), 0) AS inflow,
          array_agg(txid ORDER BY height DESC) FILTER (WHERE delta < 0) AS txs
        FROM "AddressDelta" WHERE owner = ${rule.target!} AND height > ${winFrom} AND height <= ${to} ${p.runeId ? Prisma.sql`AND "runeId" = ${p.runeId}` : Prisma.empty}
        GROUP BY "runeId" HAVING sum(delta) < 0`;
      const runes = await runeMap(db, rows.map((r) => r.runeId));
      for (const r of rows) {
        const h = await db.holding.findUnique({ where: { owner_runeId: { owner: rule.target!, runeId: r.runeId } } });
        const net = B(r.outflow) - B(r.inflow);
        const held = B(h?.balance) + net; // position before the net outflow
        const shed = ratio(net, held || 1n);
        if (shed < p.minShed) continue;
        const rune = runes.get(r.runeId);
        out.push({
          dedupeKey: `dist:${r.runeId}:${Math.floor(to / p.windowBlocks)}`,
          title: `${short(rule.target!)} is distributing ${rune?.spacedName ?? r.runeId}`,
          body: `Net outflow of ${pct(shed)} of the position over the last ${p.windowBlocks} blocks (${r.txs.length} outbound txs)`,
          payload: { runeId: r.runeId, owner: rule.target, netOutflow: net.toString(), shed, txids: r.txs.slice(0, 10), window: [winFrom + 1, to] },
          height: to,
        });
      }
      break;
    }
  }
  return out;
}

async function runeMap(db: DB, ids: string[]) {
  const u = [...new Set(ids)];
  if (!u.length) return new Map<string, Prisma.RuneGetPayload<object>>();
  return new Map((await db.rune.findMany({ where: { id: { in: u } } })).map((r) => [r.id, r]));
}

/** Holder snapshot for a rune at the current indexed height. */
export async function takeSnapshot(runeId: string, height: number, db: DB = prisma) {
  const balances = (await db.holding.findMany({ where: { runeId, balance: { gt: 0 } }, select: { balance: true } })).map((h) => B(h.balance));
  const c = concentration(balances);
  await db.holderSnapshot.upsert({
    where: { runeId_height: { runeId, height } },
    create: { runeId, height, holders: c.holders, top1Share: c.top1Share, top10Share: c.top10Share, hhi: c.hhi, gini: c.gini },
    update: { holders: c.holders, top1Share: c.top1Share, top10Share: c.top10Share, hhi: c.hhi, gini: c.gini },
  });
  return c;
}
