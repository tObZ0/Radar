/**
 * Chain follower: tracks the tip, downloads each new raw block, verifies it (merkle root, header
 * hash, parent link), decodes runes/inscriptions/movements, stores them idempotently, and runs the
 * significance detectors. Reorgs roll back and replay.
 */
import { analyzeBlock, detectBlockEvents, parseBlock, parseTx, etchingFromTx, GENESIS_RUNE, type BlockIntel, type CandidateEvent, type RuneMeta } from "@scribe/core";
import { agentState, ingestBlock, rollbackFrom, upsertBackfilledRune, linkPendingRuneEvents, enqueueJob, Prisma } from "@scribe/db";
import { detectorConfig, setActivity, type Ctx } from "./context";

export async function followChain(ctx: Ctx): Promise<{ processed: number; tip: number }> {
  const tip = await ctx.chain.tipHeight();
  const last = await ctx.db.block.findFirst({ orderBy: { height: "desc" } });
  await ctx.db.agentState.update({ where: { id: 1 }, data: { tipHeight: tip } });

  if (last) {
    // Reorg check: our stored tip must still be on the best chain.
    const hashAtLast = await ctx.chain.blockHash(last.height).catch(() => null);
    if (hashAtLast && hashAtLast !== last.hash) {
      const forkHeight = await findForkHeight(ctx, last.height);
      await ctx.log("warn", "follower", `Reorg detected; rolling back from ${forkHeight}`, { storedTip: last.height, storedHash: last.hash, chainHash: hashAtLast });
      await rollbackFrom(ctx.db, forkHeight);
      return { processed: 0, tip };
    }
  }

  let next = last ? last.height + 1 : Math.max(0, tip - ctx.env.initialBackfill + 1);
  let processed = 0;
  while (next <= tip && processed < ctx.env.maxBlocksPerTick) {
    const state = await agentState(ctx.db);
    if (state.paused) break;
    await setActivity(ctx, `Reading block ${next.toLocaleString("en-US")}`);
    await processHeight(ctx, next);
    processed++;
    next++;
  }
  await setActivity(ctx, null);
  return { processed, tip };
}

async function findForkHeight(ctx: Ctx, from: number): Promise<number> {
  for (let h = from; h > from - ctx.env.reorgDepth && h >= 0; h--) {
    const stored = await ctx.db.block.findUnique({ where: { height: h } });
    if (!stored) return h;
    const chainHash = await ctx.chain.blockHash(h);
    if (chainHash === stored.hash) return h + 1;
  }
  return from - ctx.env.reorgDepth + 1;
}

export async function processHeight(ctx: Ctx, height: number) {
  const t0 = Date.now();
  const hash = await ctx.chain.blockHash(height);
  const raw = await ctx.chain.rawBlock(hash);
  const block = parseBlock(raw);
  if (block.header.hash !== hash) throw new Error(`block hash mismatch at ${height}: provider said ${hash}, header hashes to ${block.header.hash}`);
  const prev = await ctx.db.block.findUnique({ where: { height: height - 1 } });
  if (prev && prev.hash !== block.header.prevHash) throw new Error(`parent mismatch at ${height}; reorg in progress`);

  const intel = analyzeBlock(block, height);
  const summary = await ctx.chain.blockSummary(hash).catch(() => null);

  // Resolve metadata for runes referenced in this block but etched before Scribe was watching.
  const t1 = Date.now();
  await resolveUnknownRunes(ctx, intel);
  const t2 = Date.now();

  const res = await ingestBlock(ctx.db, intel, { totalFeesSats: summary?.totalFeesSats ?? null, medianFeeRate: summary?.medianFeeRate ?? null, pool: summary?.pool ?? null }, ctx.chain.name);
  for (const id of res.unknownRuneIds) await enqueueJob(ctx.db, "resolve_rune", { runeId: id }, { dedupeKey: `resolve_rune:${id}` });
  for (const e of intel.etchings.filter((x) => x.nameCheck === "ok" && x.commitmentInput !== null))
    await enqueueJob(ctx.db, "verify_commitment", { runeId: e.runeId, txid: e.txid, input: e.commitmentInput, height }, { dedupeKey: `verify_commitment:${e.runeId}` });

  const events = await detect(ctx, intel, prev ? { height: prev.height, time: Math.floor(prev.time.getTime() / 1000), bits: prev.bits } : null);
  const st = await agentState(ctx.db);
  let stored = 0;
  for (const ev of events) if (await storeEvent(ctx, ev, st.observationMinScore)) stored++;

  // Only move forward: reindexing an older block must not rewind the indexed height.
  await ctx.db.agentState.updateMany({ where: { id: 1, OR: [{ indexedHeight: null }, { indexedHeight: { lt: height } }] }, data: { indexedHeight: height } });
  await ctx.log("info", "follower", `Indexed block ${height}`, {
    hash,
    txs: intel.txCount,
    runestones: intel.runestones,
    etchings: intel.etchings.length,
    inscriptions: intel.inscriptions.length,
    notable: intel.notable.length,
    eventsDetected: events.length,
    eventsStored: stored,
    ms: Date.now() - t0,
    resolveMs: t2 - t1,
  });
}

async function resolveUnknownRunes(ctx: Ctx, intel: BlockIntel) {
  const ids = [...new Set(intel.runeEvents.map((e) => e.runeId).filter((x): x is string => !!x))];
  const thisBlock = new Set(intel.etchings.map((e) => e.runeId));
  const known = new Set((await ctx.db.rune.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((r) => r.id));
  const missing = ids.filter((id) => !known.has(id) && !thisBlock.has(id)).slice(0, ctx.env.resolveRunesPerBlock);
  const queue = [...missing];
  const workers = Array.from({ length: 6 }, async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      try {
        await resolveRune(ctx, id, false);
      } catch {
        /* left for the resolve_rune job */
      }
    }
  });
  await Promise.all(workers);
}

/**
 * Fetch the etching transaction for a rune id (block:tx) and decode its metadata.
 * Network failures throw (and are retried). Outcomes that can never change return a status
 * instead, so the job finishes rather than retrying forever:
 *   - "not_an_etching": the referenced transaction carries no etching (e.g. an edict naming a
 *     rune id that was never etched);
 *   - "name_taken": another rune already holds that name, so this etching created nothing.
 * Pending events are linked only when the rune row really exists.
 */
export type RuneResolution = "resolved" | "not_an_etching" | "name_taken";
export async function resolveRune(ctx: Ctx, runeId: string, link = true): Promise<RuneResolution> {
  if (runeId === GENESIS_RUNE.runeId) {
    await upsertBackfilledRune(ctx.db, { ...GENESIS_RUNE, terms: { ...GENESIS_RUNE.terms } }, 1, null);
    if (link) await linkPendingRuneEvents(ctx.db, runeId);
    return "resolved";
  }
  const [b, t] = runeId.split(":").map(Number) as [number, number];
  const hash = await ctx.esplora.blockHash(b);
  const txid = await ctx.esplora.blockTxid(hash, t);
  const tx = parseTx(await ctx.esplora.txHex(txid));
  if (tx.txid !== txid) throw new Error(`tx hex does not hash to ${txid}`);
  const fixed = etchingFromTx(tx, t, b);
  if (!fixed) return "not_an_etching";
  const stored = await upsertBackfilledRune(ctx.db, fixed, b, null);
  if (!stored) return "name_taken";
  if (link) await linkPendingRuneEvents(ctx.db, runeId);
  return "resolved";
}

async function detect(ctx: Ctx, intel: BlockIntel, prevBlock: { height: number; time: number; bits: number } | null): Promise<CandidateEvent[]> {
  const st = await agentState(ctx.db);
  const cfg = detectorConfig(st.detectorConfig);
  const h = intel.height;

  // Inscription baseline: average over previous up-to-144 indexed blocks (needs ≥ 6 to be meaningful).
  const prior = await ctx.db.block.aggregate({ where: { height: { lt: h, gte: h - 144 } }, _avg: { inscriptions: true }, _count: true });
  const inscriptionBaseline = prior._count >= 6 ? (prior._avg.inscriptions ?? null) : null;

  // Mint windows per rune: this window vs average of up to 6 preceding windows.
  const W = cfg.mintWindowBlocks;
  const windowRows = await ctx.db.$queryRaw<{ runeId: string; win: bigint; base: bigint; baseBlocks: bigint }[]>`
    SELECT "runeId",
      COALESCE(SUM(mints) FILTER (WHERE "blockHeight" > ${h - W}), 0) AS win,
      COALESCE(SUM(mints) FILTER (WHERE "blockHeight" <= ${h - W}), 0) AS base,
      (SELECT COUNT(*) FROM "Block" WHERE height > ${h - 7 * W} AND height <= ${h - W}) AS "baseBlocks"
    FROM "RuneBlockStat" WHERE "blockHeight" > ${h - 7 * W} AND "blockHeight" <= ${h}
    GROUP BY "runeId" HAVING COALESCE(SUM(mints) FILTER (WHERE "blockHeight" > ${h - W}), 0) >= ${cfg.mintSurgeMin}`;
  const metas = new Map<string, RuneMeta>();
  const referenced = [...new Set([...windowRows.map((r) => r.runeId), ...intel.runeEvents.map((e) => e.runeId).filter((x): x is string => !!x)])];
  for (const r of await ctx.db.rune.findMany({ where: { id: { in: referenced } }, select: { id: true, spacedName: true, symbol: true, divisibility: true } }))
    metas.set(r.id, { runeId: r.id, spacedName: r.spacedName, symbol: r.symbol, divisibility: r.divisibility });

  const mintWindows = windowRows.map((r) => {
    const baseWindows = Number(r.baseBlocks) / W;
    return { runeId: r.runeId, windowMints: Number(r.win), baselinePerWindow: baseWindows >= 1 ? Number(r.base) / baseWindows : null, meta: metas.get(r.runeId) ?? null };
  });
  return detectBlockEvents(intel, { prevBlock, inscriptionBaseline, mintWindows, runeMeta: (id) => metas.get(id) ?? null }, cfg);
}

/** Persist a candidate event (duplicate subjectKey = no-op). Below threshold → ROUTINE. */
export async function storeEvent(ctx: Ctx, ev: CandidateEvent, minScore: number): Promise<boolean> {
  // skipDuplicates: a subject already recorded (e.g. a mint surge in the same window) is a no-op.
  const r = await ctx.db.detectedEvent.createMany({
    skipDuplicates: true,
    data: [
      {
        type: ev.type,
        subjectKey: ev.subjectKey,
        score: ev.score,
        status: ev.score >= minScore ? "DETECTED" : "ROUTINE",
        blockHeight: ev.height,
        headline: ev.headline,
        facts: ev.facts as unknown as Prisma.InputJsonValue,
        interpretation: ev.interpretation,
        evidence: ev.evidence as unknown as Prisma.InputJsonValue,
        data: ev.data as Prisma.InputJsonValue,
        processedAt: ev.score >= minScore ? null : new Date(),
      },
    ],
  });
  return r.count > 0;
}

