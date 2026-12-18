/**
 * Idempotent ingestion of an analyzed block. Natural keys (height, txid+seq, inscription id)
 * make replays no-ops; `rollbackFrom` undoes everything at or above a height for reorgs.
 */
import { Prisma, type PrismaClient } from "../generated/client/index.js";

type Tx = Prisma.TransactionClient;

/** Structural subset of @scribe/core BlockIntel (kept local to avoid a package cycle). */
export type IngestBlock = {
  height: number;
  hash: string;
  prevHash: string;
  time: number;
  bits: number;
  txCount: number;
  size: number;
  weight: number;
  coinbaseTag: string | null;
  subsidyAndFeesSats: string;
  runestones: number;
  cenotaphs: number;
  etchings: {
    runeId: string;
    txid: string;
    runeNumber: string;
    name: string;
    spacedName: string;
    reservedName: boolean;
    symbol: string | null;
    divisibility: number;
    spacers: number;
    premine: string;
    terms: { amount: string | null; cap: string | null; heightStart: string | null; heightEnd: string | null; offsetStart: string | null; offsetEnd: string | null } | null;
    turbo: boolean;
    cenotaph: boolean;
    commitmentInput: number | null;
    nameCheck: string;
  }[];
  runeEvents: { kind: "ETCHING" | "MINT" | "TRANSFER" | "BURN" | "CENOTAPH"; runeId: string | null; txid: string; txIndex: number; seq: number; amount: string | null; vout: number | null; address: string | null; details: Record<string, unknown> }[];
  inscriptions: {
    id: string;
    txid: string;
    txIndex: number;
    index: number;
    input: number;
    contentType: string | null;
    contentEncoding: string | null;
    contentLength: number;
    metaprotocol: string | null;
    protocol: string | null;
    protocolOp: string | null;
    protocolTick: string | null;
    parents: string[];
    delegate: string | null;
    pointer: string | null;
    initialVout: number | null;
    initialAddress: string | null;
    preview: string | null;
    content: Uint8Array | null;
    flags: string[];
  }[];
  notable: { txid: string; txIndex: number; kind: string; totalOutSats: string; inputs: number; outputs: number; topOutputs: unknown[] }[];
};

export type BlockExtras = { totalFeesSats: number | null; medianFeeRate: number | null; pool: string | null };

const d = (v: string | null | undefined) => (v === null || v === undefined ? null : new Prisma.Decimal(v));
const big = (v: string | null | undefined) => (v === null || v === undefined ? null : BigInt(v));
/** Postgres text cannot hold NUL bytes. */
const clean = (s: string | null) => (s === null ? null : s.replace(/\u0000/g, ""));

export async function ingestBlock(db: PrismaClient, b: IngestBlock, extras: BlockExtras, source: string): Promise<{ newRunes: number; events: number; unknownRuneIds: string[] }> {
  const time = new Date(b.time * 1000);
  const counts = { mints: 0, transfers: 0, burns: 0 };
  for (const e of b.runeEvents) {
    if (e.kind === "MINT") counts.mints++;
    else if (e.kind === "TRANSFER") counts.transfers++;
    else if (e.kind === "BURN") counts.burns++;
  }
  const validEtchings = b.etchings.filter((e) => e.nameCheck === "ok");

  return db.$transaction(
    async (tx: Tx) => {
      await tx.block.upsert({
        where: { height: b.height },
        create: {
          height: b.height,
          hash: b.hash,
          prevHash: b.prevHash,
          time,
          bits: b.bits,
          txCount: b.txCount,
          size: b.size,
          weight: b.weight,
          coinbaseTag: clean(b.coinbaseTag),
          rewardSats: BigInt(b.subsidyAndFeesSats),
          totalFeesSats: extras.totalFeesSats === null ? null : BigInt(extras.totalFeesSats),
          medianFeeRate: extras.medianFeeRate,
          pool: extras.pool,
          runestones: b.runestones,
          cenotaphs: b.cenotaphs,
          etchings: validEtchings.length,
          mints: counts.mints,
          transfers: counts.transfers,
          burns: counts.burns,
          inscriptions: b.inscriptions.length,
          source,
        },
        update: {},
      });

      // Etchings first so events can reference them.
      let newRunes = 0;
      for (const e of validEtchings) {
        const exists = await tx.rune.findUnique({ where: { id: e.runeId }, select: { id: true } });
        if (exists) continue;
        const nameTaken = await tx.rune.findUnique({ where: { name: e.name }, select: { id: true } });
        if (nameTaken) continue; // a name can only be etched once; the later etching is invalid
        await tx.rune.create({
          data: {
            id: e.runeId,
            number: new Prisma.Decimal(e.runeNumber),
            name: e.name,
            spacedName: e.spacedName,
            symbol: e.symbol,
            divisibility: e.divisibility,
            spacers: e.spacers,
            premine: new Prisma.Decimal(e.premine),
            termsAmount: d(e.terms?.amount),
            termsCap: d(e.terms?.cap),
            termsHeightStart: big(e.terms?.heightStart),
            termsHeightEnd: big(e.terms?.heightEnd),
            termsOffsetStart: big(e.terms?.offsetStart),
            termsOffsetEnd: big(e.terms?.offsetEnd),
            turbo: e.turbo,
            cenotaph: e.cenotaph,
            reservedName: e.reservedName,
            etchingTxid: e.txid,
            etchingHeight: b.height,
            etchingTime: time,
            commitmentInput: e.commitmentInput,
            commitmentStatus: e.reservedName ? "not_required" : e.commitmentInput === null ? "failed:no_commitment_push" : "unverified",
            firstSeenHeight: b.height,
            lastActivityHeight: b.height,
          },
        });
        newRunes++;
      }

      // Events reference runes Scribe knows; unknown rune ids are kept with runeId set and resolved later.
      const known = new Set((await tx.rune.findMany({ where: { id: { in: [...new Set(b.runeEvents.map((e) => e.runeId).filter((x): x is string => !!x))] } }, select: { id: true } })).map((r) => r.id));
      const unknownIds = [...new Set(b.runeEvents.map((e) => e.runeId).filter((x): x is string => !!x && !known.has(x)))];
      await tx.runeEvent.createMany({
        data: b.runeEvents.map((e) => ({
          kind: e.kind,
          runeId: e.runeId && known.has(e.runeId) ? e.runeId : null,
          txid: e.txid,
          txIndex: e.txIndex,
          seq: e.seq,
          blockHeight: b.height,
          amount: d(e.amount),
          vout: e.vout,
          address: e.address,
          details: { ...e.details, ...(e.runeId && !known.has(e.runeId) ? { pendingRuneId: e.runeId } : {}) } as Prisma.InputJsonValue,
        })),
        skipDuplicates: true,
      });

      // Per-rune per-block stats and counters
      const per = new Map<string, { mints: number; transfers: number; burns: number }>();
      for (const e of b.runeEvents) {
        if (!e.runeId || !known.has(e.runeId)) continue;
        const s = per.get(e.runeId) ?? { mints: 0, transfers: 0, burns: 0 };
        if (e.kind === "MINT") s.mints++;
        else if (e.kind === "TRANSFER") s.transfers++;
        else if (e.kind === "BURN") s.burns++;
        else continue;
        per.set(e.runeId, s);
      }
      for (const [runeId, s] of per) {
        const existing = await tx.runeBlockStat.findUnique({ where: { runeId_blockHeight: { runeId, blockHeight: b.height } } });
        if (existing) continue; // replay
        await tx.runeBlockStat.create({ data: { runeId, blockHeight: b.height, ...s } });
        await tx.rune.update({
          where: { id: runeId },
          data: { mintsObserved: { increment: s.mints }, transfersObserved: { increment: s.transfers }, burnsObserved: { increment: s.burns }, lastActivityHeight: b.height },
        });
      }

      // Inscriptions (chunked createMany)
      const rows = b.inscriptions.map((i) => ({
        id: i.id,
        txid: i.txid,
        index: i.index,
        input: i.input,
        blockHeight: b.height,
        txIndex: i.txIndex,
        time,
        contentType: clean(i.contentType)?.slice(0, 255) ?? null,
        contentEncoding: clean(i.contentEncoding)?.slice(0, 64) ?? null,
        contentLength: i.contentLength,
        metaprotocol: clean(i.metaprotocol)?.slice(0, 255) ?? null,
        protocol: clean(i.protocol)?.slice(0, 32) ?? null,
        protocolOp: clean(i.protocolOp)?.slice(0, 32) ?? null,
        protocolTick: clean(i.protocolTick)?.slice(0, 64) ?? null,
        parents: i.parents,
        delegate: i.delegate,
        pointer: i.pointer,
        initialVout: i.initialVout,
        initialAddress: i.initialAddress,
        preview: clean(i.preview),
        content: i.content ? Buffer.from(i.content) : null,
        flags: i.flags,
      }));
      for (let k = 0; k < rows.length; k += 500) await tx.inscription.createMany({ data: rows.slice(k, k + 500), skipDuplicates: true });

      await tx.notableTx.createMany({
        data: b.notable.map((n) => ({ txid: n.txid, blockHeight: b.height, txIndex: n.txIndex, kind: n.kind, totalOutSats: BigInt(n.totalOutSats), inputs: n.inputs, outputs: n.outputs, topOutputs: n.topOutputs as Prisma.InputJsonValue, time })),
        skipDuplicates: true,
      });

      return { newRunes, events: b.runeEvents.length, unknownRuneIds: unknownIds };
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
}

/** Delete everything derived from blocks at or above `height` (chain reorganization). */
export async function rollbackFrom(db: PrismaClient, height: number) {
  await db.$transaction(async (tx: Tx) => {
    const stats = await tx.runeBlockStat.findMany({ where: { blockHeight: { gte: height } } });
    for (const s of stats) {
      await tx.rune.updateMany({
        where: { id: s.runeId },
        data: { mintsObserved: { decrement: s.mints }, transfersObserved: { decrement: s.transfers }, burnsObserved: { decrement: s.burns } },
      });
    }
    await tx.runeBlockStat.deleteMany({ where: { blockHeight: { gte: height } } });
    await tx.runeEvent.deleteMany({ where: { blockHeight: { gte: height } } });
    await tx.rune.deleteMany({ where: { etchingHeight: { gte: height } } });
    await tx.inscription.deleteMany({ where: { blockHeight: { gte: height } } });
    await tx.notableTx.deleteMany({ where: { blockHeight: { gte: height } } });
    // events detected from orphaned blocks are marked, not deleted, to keep the audit trail
    await tx.detectedEvent.updateMany({ where: { blockHeight: { gte: height }, status: { in: ["DETECTED", "ANALYZING"] } }, data: { status: "FAILED", lastError: "block orphaned by reorg" } });
    await tx.block.deleteMany({ where: { height: { gte: height } } });
  });
}

type EtchingLike = IngestBlock["etchings"][number];

/** Store rune metadata decoded from an etching transaction fetched after the fact. */
export async function upsertBackfilledRune(db: PrismaClient, e: EtchingLike, height: number, time: Date | null) {
  const taken = await db.rune.findUnique({ where: { name: e.name }, select: { id: true } });
  if (taken && taken.id !== e.runeId) return false;
  await db.rune.upsert({
    where: { id: e.runeId },
    update: {},
    create: {
      id: e.runeId,
      number: new Prisma.Decimal(e.runeNumber),
      name: e.name,
      spacedName: e.spacedName,
      symbol: e.symbol,
      divisibility: e.divisibility,
      spacers: e.spacers,
      premine: new Prisma.Decimal(e.premine),
      termsAmount: d(e.terms?.amount),
      termsCap: d(e.terms?.cap),
      termsHeightStart: big(e.terms?.heightStart),
      termsHeightEnd: big(e.terms?.heightEnd),
      termsOffsetStart: big(e.terms?.offsetStart),
      termsOffsetEnd: big(e.terms?.offsetEnd),
      turbo: e.turbo,
      cenotaph: e.cenotaph,
      reservedName: e.reservedName,
      etchingTxid: e.txid,
      etchingHeight: height,
      etchingTime: time,
      commitmentInput: e.commitmentInput,
      commitmentStatus: "historical",
      observedEtching: false,
      firstSeenHeight: height,
      lastActivityHeight: height,
    },
  });
  return true;
}

/** Attach events that referenced `runeId` before its metadata was known, and rebuild its stats. */
export async function linkPendingRuneEvents(db: PrismaClient, runeId: string) {
  await db.$executeRaw`UPDATE "RuneEvent" SET "runeId" = ${runeId} WHERE "runeId" IS NULL AND details->>'pendingRuneId' = ${runeId}`;
  await recomputeRuneStats(db, runeId);
}

export async function recomputeRuneStats(db: PrismaClient, runeId: string) {
  const rows = await db.$queryRaw<{ h: number; mints: bigint; transfers: bigint; burns: bigint }[]>`
    SELECT "blockHeight" AS h,
      count(*) FILTER (WHERE kind = 'MINT') AS mints,
      count(*) FILTER (WHERE kind = 'TRANSFER') AS transfers,
      count(*) FILTER (WHERE kind = 'BURN') AS burns
    FROM "RuneEvent" WHERE "runeId" = ${runeId} AND kind IN ('MINT','TRANSFER','BURN') GROUP BY "blockHeight"`;
  await db.$transaction(async (tx: Tx) => {
    await tx.runeBlockStat.deleteMany({ where: { runeId } });
    if (rows.length) await tx.runeBlockStat.createMany({ data: rows.map((r) => ({ runeId, blockHeight: r.h, mints: Number(r.mints), transfers: Number(r.transfers), burns: Number(r.burns) })) });
    const sum = rows.reduce((a, r) => ({ m: a.m + Number(r.mints), t: a.t + Number(r.transfers), b: a.b + Number(r.burns), h: Math.max(a.h, r.h) }), { m: 0, t: 0, b: 0, h: 0 });
    await tx.rune.update({ where: { id: runeId }, data: { mintsObserved: sum.m, transfersObserved: sum.t, burnsObserved: sum.b, ...(sum.h ? { lastActivityHeight: sum.h } : {}) } });
  });
}
