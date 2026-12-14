/**
 * PostgreSQL implementation of the Runes index state: IndexContext reads for
 * the engine, atomic per-block persistence of BlockEffects, and exact
 * rollback for reorgs. Every derived row carries its block height, so
 * rolling back is "subtract what blocks > h added, delete their rows".
 */
import { Prisma, prisma as defaultPrisma, type PrismaClient } from "@rune/db";
import {
  type BlockEffects,
  type IndexContext,
  type OutpointBalance,
  type Prevout,
  type RuneEntry,
  maxSupply,
  mintWindow,
  mintedSupply,
  spacedName,
} from "@rune/protocol";

type Tx = Prisma.TransactionClient;
const CHUNK = 5000;

function chunks<T>(a: T[], n = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
}

const s = (v: bigint | number) => v.toString();

type RuneRow = Prisma.RuneGetPayload<object>;

export function rowToEntry(r: RuneRow): RuneEntry {
  const hasTerms = r.termsAmount !== null || r.termsCap !== null || r.heightStart !== null || r.heightEnd !== null || r.offsetStart !== null || r.offsetEnd !== null || r.mintable;
  return {
    id: r.id,
    block: BigInt(r.block),
    tx: r.txIndex,
    number: r.number,
    rune: BigInt(r.runeValue),
    name: r.name,
    spacers: r.spacers,
    symbol: r.symbol,
    divisibility: r.divisibility,
    premine: BigInt(r.premine.toFixed(0)),
    terms: hasTerms
      ? {
          amount: r.termsAmount ? BigInt(r.termsAmount.toFixed(0)) : null,
          cap: r.termsCap ? BigInt(r.termsCap.toFixed(0)) : null,
          heightStart: r.heightStart,
          heightEnd: r.heightEnd,
          offsetStart: r.offsetStart,
          offsetEnd: r.offsetEnd,
        }
      : null,
    turbo: r.turbo,
    mints: BigInt(r.mints.toFixed(0)),
    burned: BigInt(r.burned.toFixed(0)),
    etchingTxid: r.etchingTx,
    timestamp: Math.floor(r.etchedAt.getTime() / 1000),
    cenotaph: r.cenotaph,
  };
}

function entryToRow(e: RuneEntry, extra: { commitTx: string | null; commitFunder: string | null; complete: boolean }): Prisma.RuneCreateManyInput {
  const w = mintWindow(e);
  return {
    id: e.id,
    block: Number(e.block),
    txIndex: e.tx,
    number: e.number,
    runeValue: s(e.rune),
    name: e.name,
    spacedName: spacedName(e.name, e.spacers),
    spacers: e.spacers,
    symbol: e.symbol,
    divisibility: e.divisibility,
    premine: s(e.premine),
    termsAmount: e.terms?.amount != null ? s(e.terms.amount) : null,
    termsCap: e.terms?.cap != null ? s(e.terms.cap) : null,
    heightStart: e.terms?.heightStart ?? null,
    heightEnd: e.terms?.heightEnd ?? null,
    offsetStart: e.terms?.offsetStart ?? null,
    offsetEnd: e.terms?.offsetEnd ?? null,
    mintStart: w.start,
    mintEnd: w.end,
    mintable: e.terms !== null,
    turbo: e.turbo,
    cenotaph: e.cenotaph,
    etchingTx: e.etchingTxid,
    etchedAt: new Date(e.timestamp * 1000),
    commitTx: extra.commitTx,
    commitFunder: extra.commitFunder,
    mints: s(e.mints),
    burned: s(e.burned),
    minted: s(mintedSupply(e)),
    maxSupply: s(maxSupply(e)),
    complete: extra.complete,
  };
}

export interface IndexerStateRow {
  network: string;
  mode: "full" | "window";
  startHeight: number;
  height: number;
  hash: string;
  runeCount: number;
}

export class PgRuneStore {
  constructor(
    readonly db: PrismaClient = defaultPrisma,
    private readonly prevoutFn?: (txid: string, vout: number) => Promise<Prevout>,
  ) {}

  async state(): Promise<IndexerStateRow | null> {
    const st = await this.db.indexerState.findUnique({ where: { id: "runes" } });
    return st ? { network: st.network, mode: st.mode as "full" | "window", startHeight: st.startHeight, height: st.height, hash: st.hash, runeCount: st.runeCount } : null;
  }

  /** Initializes an empty index. `height` is the last block considered indexed (start − 1). */
  async init(o: { network: string; mode: "full" | "window"; startHeight: number; source: string; genesis: RuneEntry | null }) {
    await this.db.$transaction(async (tx) => {
      if (o.genesis) await tx.rune.create({ data: { ...entryToRow(o.genesis, { commitTx: null, commitFunder: null, complete: o.mode === "full" }) } as Prisma.RuneCreateInput });
      await tx.indexerState.create({
        data: { id: "runes", network: o.network, mode: o.mode, startHeight: o.startHeight, height: o.startHeight - 1, hash: "", runeCount: o.genesis ? 1 : 0, source: o.source },
      });
    });
  }

  /** IndexContext bound to the current state for one block. */
  context(runeCount: number): IndexContext {
    const db = this.db;
    const prevoutFn = this.prevoutFn;
    return {
      runeCount,
      async loadOutpoints(keys) {
        const m = new Map<string, OutpointBalance>();
        for (const part of chunks(keys)) {
          if (part.length === 0) continue;
          const rows = await db.$queryRaw<{ outpoint: string; runeId: string; owner: string; amount: Prisma.Decimal }[]>`
            SELECT outpoint, "runeId", owner, amount FROM "RuneOutput" WHERE outpoint = ANY(${part}::text[]) AND "spentHeight" IS NULL`;
          for (const r of rows) {
            let o = m.get(r.outpoint);
            if (!o) m.set(r.outpoint, (o = { owner: r.owner, balances: new Map() }));
            o.balances.set(r.runeId, BigInt(r.amount.toFixed(0)));
          }
        }
        return m;
      },
      async loadRunes(ids) {
        const m = new Map<string, RuneEntry>();
        if (ids.length === 0) return m;
        for (const r of await db.rune.findMany({ where: { id: { in: ids } } })) m.set(r.id, rowToEntry(r));
        return m;
      },
      async existingRunes(values) {
        if (values.length === 0) return new Set();
        const rows = await db.rune.findMany({ where: { runeValue: { in: values.map(String) } }, select: { runeValue: true } });
        return new Set(rows.map((r) => BigInt(r.runeValue)));
      },
      async getPrevout(txid, vout) {
        if (!prevoutFn) throw new Error("no prevout source configured");
        return prevoutFn(txid, vout);
      },
    };
  }

  /** Persists one block's effects atomically and advances the checkpoint. */
  async apply(fx: BlockEffects, o: { txCount: number; complete: boolean }): Promise<void> {
    const H = fx.height;
    const time = new Date(fx.time * 1000);
    await this.db.$transaction(
      async (tx) => {
        let mintsTotal = 0n;
        for (const v of fx.mints.values()) mintsTotal += v;
        await tx.block.create({
          data: { height: H, hash: fx.hash, prevHash: fx.prevHash, time, txCount: o.txCount, runestones: fx.runestones, cenotaphs: fx.cenotaphs, etchings: fx.etched.length, mints: Number(mintsTotal) },
        });

        // new runes
        if (fx.etched.length) {
          const info = new Map(fx.etchings.map((e) => [e.runeId, e]));
          await tx.rune.createMany({
            data: fx.etched.map((e) => entryToRow(e, { commitTx: info.get(e.id)?.commitTxid ?? null, commitFunder: info.get(e.id)?.commitFunder ?? null, complete: true })),
          });
        }
        // updated counters (absolute post-block values from the engine)
        for (const e of fx.updated.values()) {
          await tx.rune.update({ where: { id: e.id }, data: { mints: s(e.mints), burned: s(e.burned), minted: s(mintedSupply(e)) } });
        }

        // outputs
        for (const part of chunks(fx.created)) {
          await tx.runeOutput.createMany({
            data: part.map((c) => ({ outpoint: c.outpoint, runeId: c.runeId, txid: c.txid, vout: c.vout, owner: c.owner, amount: s(c.amount), height: H })),
          });
        }
        for (const part of chunks(fx.spent)) {
          await tx.$executeRaw`
            UPDATE "RuneOutput" o SET "spentTxid" = v.txid, "spentHeight" = ${H}
            FROM unnest(${part.map((p) => p.outpoint)}::text[], ${part.map((p) => p.runeId)}::text[], ${part.map((p) => p.spentTxid)}::text[]) AS v(outpoint, rune, txid)
            WHERE o.outpoint = v.outpoint AND o."runeId" = v.rune`;
        }

        // per-tx summaries and address deltas
        const runeTx: Prisma.RuneTxCreateManyInput[] = [];
        const deltas: Prisma.AddressDeltaCreateManyInput[] = [];
        const holding = new Map<string, { owner: string; runeId: string; delta: bigint; txs: number }>();
        const touched = new Map<string, number>(); // runeId -> tx count
        for (const t of fx.txs) {
          for (const [runeId, r] of t.runes) {
            let moved = 0n, senders = 0, receivers = 0;
            for (const [owner, d] of r.deltas) {
              if (d > 0n) { moved += d; receivers++; } else if (d < 0n) senders++;
              deltas.push({ txid: t.txid, runeId, owner, delta: s(d), height: H, txIndex: t.txIndex, time });
              const k = `${owner}\u0000${runeId}`;
              const h = holding.get(k) ?? { owner, runeId, delta: 0n, txs: 0 };
              h.delta += d;
              h.txs++;
              holding.set(k, h);
            }
            runeTx.push({
              txid: t.txid, runeId, height: H, txIndex: t.txIndex, time,
              minted: s(r.minted), premine: s(r.premine), burned: s(r.burned), moved: s(moved), senders, receivers,
              artifact: t.artifact?.type ?? "none",
              isEtching: t.artifact?.etching === runeId,
              isMint: t.mintValid && t.artifact?.mint === runeId,
            });
            touched.set(runeId, (touched.get(runeId) ?? 0) + 1);
          }
        }
        for (const part of chunks(runeTx)) await tx.runeTx.createMany({ data: part });
        for (const part of chunks(deltas)) await tx.addressDelta.createMany({ data: part });

        const hs = [...holding.values()];
        for (const part of chunks(hs)) {
          await tx.$executeRaw`
            INSERT INTO "Holding" (owner, "runeId", balance, "firstHeight", "lastHeight", "txCount")
            SELECT v.owner, v.rune, v.delta, ${H}, ${H}, v.txs
            FROM unnest(${part.map((p) => p.owner)}::text[], ${part.map((p) => p.runeId)}::text[], ${part.map((p) => s(p.delta))}::numeric[], ${part.map((p) => p.txs)}::int[]) AS v(owner, rune, delta, txs)
            ON CONFLICT (owner, "runeId") DO UPDATE SET balance = "Holding".balance + EXCLUDED.balance, "lastHeight" = EXCLUDED."lastHeight", "txCount" = "Holding"."txCount" + EXCLUDED."txCount"`;
        }

        // rune activity counters + holder counts for runes touched in this block
        const ids = [...touched.keys()];
        for (const part of chunks(ids, 1000)) {
          await tx.$executeRaw`
            UPDATE "Rune" r SET "txCount" = r."txCount" + v.n, "lastActivity" = ${H},
              holders = (SELECT count(*) FROM "Holding" h WHERE h."runeId" = r.id AND h.balance > 0)
            FROM unnest(${part}::text[], ${part.map((id) => touched.get(id)!)}::int[]) AS v(id, n)
            WHERE r.id = v.id`;
        }

        await tx.indexerState.update({
          where: { id: "runes" },
          data: { height: H, hash: fx.hash, runeCount: { increment: fx.etched.length }, lastError: null },
        });
      },
      { timeout: 120_000, maxWait: 30_000 },
    );
  }

  /** Removes every block above `target` and everything derived from them. */
  async rollbackTo(target: number): Promise<void> {
    await this.db.$transaction(
      async (tx) => {
        const affectedRunes = (await tx.$queryRaw<{ runeId: string }[]>`SELECT DISTINCT "runeId" FROM "RuneTx" WHERE height > ${target}`).map((r) => r.runeId);

        // holdings: subtract deltas
        await tx.$executeRaw`
          UPDATE "Holding" h SET balance = h.balance - d.sum, "txCount" = h."txCount" - d.n
          FROM (SELECT owner, "runeId", sum(delta) AS sum, count(*)::int AS n FROM "AddressDelta" WHERE height > ${target} GROUP BY owner, "runeId") d
          WHERE h.owner = d.owner AND h."runeId" = d."runeId"`;
        await tx.$executeRaw`DELETE FROM "Holding" WHERE "firstHeight" > ${target}`;
        await tx.$executeRaw`
          UPDATE "Holding" h SET "lastHeight" = COALESCE((SELECT max(height) FROM "AddressDelta" d WHERE d.owner = h.owner AND d."runeId" = h."runeId" AND d.height <= ${target}), h."firstHeight")
          WHERE h."lastHeight" > ${target}`;

        // rune counters
        await tx.$executeRaw`
          UPDATE "Rune" r SET mints = r.mints - a.mints, burned = r.burned - a.burned, "txCount" = r."txCount" - a.n
          FROM (SELECT "runeId", count(*) FILTER (WHERE "isMint") AS mints, sum(burned) AS burned, count(*)::int AS n FROM "RuneTx" WHERE height > ${target} GROUP BY "runeId") a
          WHERE r.id = a."runeId"`;
        await tx.$executeRaw`UPDATE "Rune" SET minted = premine + mints * COALESCE("termsAmount", 0) WHERE id = ANY(${affectedRunes}::text[])`;

        await tx.$executeRaw`DELETE FROM "RuneOutput" WHERE height > ${target}`;
        await tx.$executeRaw`UPDATE "RuneOutput" SET "spentTxid" = NULL, "spentHeight" = NULL WHERE "spentHeight" > ${target}`;
        await tx.$executeRaw`DELETE FROM "RuneTx" WHERE height > ${target}`;
        await tx.$executeRaw`DELETE FROM "AddressDelta" WHERE height > ${target}`;
        await tx.$executeRaw`DELETE FROM "HolderSnapshot" WHERE height > ${target}`;
        await tx.$executeRaw`DELETE FROM "Rune" WHERE block > ${target} AND id <> '1:0'`;
        await tx.$executeRaw`
          UPDATE "Rune" r SET holders = (SELECT count(*) FROM "Holding" h WHERE h."runeId" = r.id AND h.balance > 0),
            "lastActivity" = (SELECT max(height) FROM "RuneTx" t WHERE t."runeId" = r.id)
          WHERE r.id = ANY(${affectedRunes}::text[])`;
        await tx.$executeRaw`DELETE FROM "Block" WHERE height > ${target}`;

        const top = await tx.block.findUnique({ where: { height: target } });
        const count = await tx.rune.count();
        await tx.indexerState.update({ where: { id: "runes" }, data: { height: target, hash: top?.hash ?? "", runeCount: count } });
      },
      { timeout: 300_000 },
    );
  }

  /** Stored hash at a height (for reorg detection). */
  async hashAt(height: number): Promise<string | null> {
    return (await this.db.block.findUnique({ where: { height }, select: { hash: true } }))?.hash ?? null;
  }

  async recordError(message: string) {
    await this.db.indexerState.update({ where: { id: "runes" }, data: { lastError: message.slice(0, 1000), lastErrorAt: new Date() } }).catch(() => {});
  }
}

