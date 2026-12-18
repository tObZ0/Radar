import "server-only";
import { runeEventsForTx, decipher, parseEnvelopes, parseTx, firstIndexer, runeNumberFromName, isBitcoinAddress, detectTextProtocol, type Measured } from "@scribe/core";
import { agentState } from "@scribe/db";
import { prisma, Prisma } from "./db";
import { sources, indexers } from "./providers";
import { cached } from "./cache";

const live = <T>(value: T, source: string): Measured<T> => ({ status: "live", value, source, fetchedAt: new Date().toISOString() });
const unavailable = (reason: string, source?: string): Measured<never> => ({ status: "unavailable", reason, source });
async function measure<T>(source: string, fn: () => Promise<T>): Promise<Measured<T>> {
  try {
    return live(await fn(), source);
  } catch (e) {
    return unavailable(e instanceof Error ? e.message : String(e), source);
  }
}

// ───────────────────────────────────────────────────────────── Agent / status

export const HEARTBEAT_STALE_MS = 60_000;

export async function agentStatus() {
  const st = await agentState(prisma);
  const online = !!st.lastHeartbeat && Date.now() - st.lastHeartbeat.getTime() < HEARTBEAT_STALE_MS;
  return { ...st, online, state: !online ? "offline" : st.paused ? "paused" : "observing" } as typeof st & { online: boolean; state: "offline" | "paused" | "observing" };
}

export async function networkNow() {
  const esplora = sources().esplora;
  const [tip, fees, mempool, adj, hashrate] = await Promise.all([
    measure(esplora.name, () => cached("tip", 10_000, () => esplora.tipHeight())),
    measure(esplora.name, () => cached("fees", 15_000, () => esplora.fees())),
    measure(esplora.name, () => cached("mempool", 15_000, () => esplora.mempool())),
    measure(esplora.name, () => cached("adj", 60_000, () => esplora.difficultyAdjustment())),
    measure(esplora.name, () => cached("hashrate", 300_000, () => esplora.hashrate())),
  ]);
  return { tip, fees, mempool, adj, hashrate };
}

export async function dashboard() {
  const since = new Date(Date.now() - 86400_000);
  const [agent, net, recentBlocks, observations, counts24, treasury, feed] = await Promise.all([
    agentStatus(),
    networkNow(),
    prisma.block.findMany({ orderBy: { height: "desc" }, take: 24, select: { height: true, hash: true, time: true, txCount: true, weight: true, runestones: true, inscriptions: true, pool: true } }),
    prisma.observation.findMany({ orderBy: { createdAt: "desc" }, take: 6 }),
    prisma.block.aggregate({ where: { time: { gte: since } }, _sum: { etchings: true, mints: true, transfers: true, burns: true, inscriptions: true, runestones: true }, _count: true }),
    treasuryOverview(),
    liveFeed(14),
  ]);
  const [runesNow, inscriptionsNow, notable, eventCounts] = await Promise.all([runeActivity(12, 6), inscriptionBreakdown(12), notableMovements(5), prisma.detectedEvent.groupBy({ by: ["status"], _count: true, where: { createdAt: { gte: since } } })]);
  const latestBlock = recentBlocks[0] ?? null;
  return { agent, net, latestBlock, recentBlocks: recentBlocks.map((b) => ({ ...b, time: b.time.toISOString() })), observations, counts24: { blocks: counts24._count, ...counts24._sum }, treasury, feed, runesNow, inscriptionsNow, notable, eventCounts };
}

export type FeedItem = { id: string; kind: "block" | "etching" | "event" | "movement" | "observation"; time: string; title: string; detail: string; href: string };

export async function liveFeed(limit = 20): Promise<FeedItem[]> {
  const [blocks, etchings, events, moves] = await Promise.all([
    prisma.block.findMany({ orderBy: { height: "desc" }, take: 6 }),
    prisma.rune.findMany({ where: { observedEtching: true }, orderBy: [{ etchingHeight: "desc" }, { id: "desc" }], take: 8 }),
    prisma.detectedEvent.findMany({ where: { status: { not: "ROUTINE" } }, orderBy: { createdAt: "desc" }, take: 8 }),
    prisma.notableTx.findMany({ orderBy: { blockHeight: "desc" }, take: 5 }),
  ]);
  const items: FeedItem[] = [
    ...blocks.map((b) => ({ id: `b${b.height}`, kind: "block" as const, time: b.time.toISOString(), title: `Block ${b.height.toLocaleString("en-US")}`, detail: `${b.txCount.toLocaleString("en-US")} txs · ${b.runestones} runestones · ${b.inscriptions} inscriptions${b.pool ? ` · ${b.pool}` : ""}`, href: `/network/block/${b.height}` })),
    ...etchings.map((r) => ({ id: `r${r.id}`, kind: "etching" as const, time: (r.etchingTime ?? r.createdAt).toISOString(), title: `Etched ${r.spacedName}`, detail: `${r.id}${r.termsAmount ? " · open mint" : " · closed supply"}`, href: `/runes/${encodeURIComponent(r.id)}` })),
    ...events.map((e) => ({ id: `e${e.id}`, kind: "event" as const, time: e.createdAt.toISOString(), title: e.headline, detail: `${e.type.replace(/_/g, " ").toLowerCase()} · score ${e.score}`, href: `/agent?event=${e.id}` })),
    ...moves.map((m) => ({ id: `m${m.txid}`, kind: "movement" as const, time: m.time.toISOString(), title: `${(Number(m.totalOutSats) / 1e8).toLocaleString("en-US", { maximumFractionDigits: Number(m.totalOutSats) >= 1e8 ? 2 : 8 })} BTC ${m.kind === "LARGE_VALUE" ? "moved" : m.kind === "CONSOLIDATION" ? "consolidated" : "fanned out"}`, detail: `${m.inputs} in · ${m.outputs} out`, href: `/network/tx/${m.txid}` })),
  ];
  return items.sort((a, b) => b.time.localeCompare(a.time)).slice(0, limit);
}

// ───────────────────────────────────────────────────────────── Runes

export async function indexedWindow(blocks: number) {
  const top = await prisma.block.findFirst({ orderBy: { height: "desc" }, select: { height: true } });
  if (!top) return null;
  const from = top.height - blocks + 1;
  const have = await prisma.block.count({ where: { height: { gte: from } } });
  return { from, to: top.height, blocksIndexed: have };
}

export async function runeActivity(windowBlocks = 12, limit = 10) {
  const w = await indexedWindow(windowBlocks);
  if (!w) return { window: null, runes: [], totals: null };
  const rows = await prisma.$queryRaw<{ runeId: string; mints: bigint; transfers: bigint; burns: bigint; prevMints: bigint }[]>`
    SELECT "runeId",
      COALESCE(SUM(mints) FILTER (WHERE "blockHeight" >= ${w.from}), 0) AS mints,
      COALESCE(SUM(transfers) FILTER (WHERE "blockHeight" >= ${w.from}), 0) AS transfers,
      COALESCE(SUM(burns) FILTER (WHERE "blockHeight" >= ${w.from}), 0) AS burns,
      COALESCE(SUM(mints) FILTER (WHERE "blockHeight" < ${w.from}), 0) AS "prevMints"
    FROM "RuneBlockStat" WHERE "blockHeight" >= ${w.from - windowBlocks}
    GROUP BY "runeId"
    HAVING COALESCE(SUM(mints + transfers + burns) FILTER (WHERE "blockHeight" >= ${w.from}), 0) > 0
    ORDER BY mints DESC, transfers DESC LIMIT ${limit}`;
  const runes = await prisma.rune.findMany({ where: { id: { in: rows.map((r) => r.runeId) } } });
  const byId = new Map(runes.map((r) => [r.id, r]));
  const prevIndexed = await prisma.block.count({ where: { height: { gte: w.from - windowBlocks, lt: w.from } } });
  const totals = await prisma.block.aggregate({ where: { height: { gte: w.from } }, _sum: { etchings: true, mints: true, transfers: true, burns: true, cenotaphs: true, runestones: true } });
  return {
    window: { ...w, previousWindowIndexed: prevIndexed },
    totals: totals._sum,
    runes: rows.map((r) => ({
      rune: byId.get(r.runeId)!,
      mints: Number(r.mints),
      transfers: Number(r.transfers),
      burns: Number(r.burns),
      prevMints: prevIndexed === windowBlocks ? Number(r.prevMints) : null,
    })).filter((r) => r.rune),
  };
}

export type RuneSort = "recent" | "mints" | "activity" | "name";

export async function listRunes(opts: { q?: string; sort?: RuneSort; filter?: "all" | "open" | "closed" | "observed"; limit?: number; offset?: number }) {
  const limit = Math.min(opts.limit ?? 30, 100);
  const where: Prisma.RuneWhereInput = {};
  const q = opts.q?.trim();
  if (q) {
    if (/^\d+:\d+$/.test(q)) where.id = q;
    else where.name = { contains: q.replace(/[•.\s]/g, "").toUpperCase() };
  }
  if (opts.filter === "open") where.termsAmount = { not: null };
  if (opts.filter === "closed") where.termsAmount = null;
  if (opts.filter === "observed") where.observedEtching = true;
  const orderBy: Prisma.RuneOrderByWithRelationInput[] =
    opts.sort === "mints" ? [{ mintsObserved: "desc" }] : opts.sort === "activity" ? [{ lastActivityHeight: "desc" }, { mintsObserved: "desc" }] : opts.sort === "name" ? [{ name: "asc" }] : [{ etchingHeight: "desc" }, { createdAt: "desc" }];
  const [items, total] = await Promise.all([prisma.rune.findMany({ where, orderBy, take: limit, skip: opts.offset ?? 0 }), prisma.rune.count({ where })]);
  return { items, total, limit, offset: opts.offset ?? 0 };
}

export async function findRune(idOrName: string) {
  const s = decodeURIComponent(idOrName).trim();
  if (/^\d+:\d+$/.test(s)) return prisma.rune.findUnique({ where: { id: s } });
  const n = runeNumberFromName(s);
  if (n === null) return null;
  return prisma.rune.findUnique({ where: { name: s.replace(/[•.]/g, "").toUpperCase() } });
}

export async function runeDetail(idOrName: string) {
  const rune = await findRune(idOrName);
  if (!rune) return null;
  const [events, stats, enrichment, holders, eventCounts] = await Promise.all([
    prisma.runeEvent.findMany({ where: { runeId: rune.id }, orderBy: [{ blockHeight: "desc" }, { txIndex: "desc" }, { seq: "desc" }], take: 50 }),
    prisma.runeBlockStat.findMany({ where: { runeId: rune.id }, orderBy: { blockHeight: "desc" }, take: 72 }),
    cached(`rune-idx:${rune.id}`, 60_000, () => firstIndexer(indexers(), (i) => i.runeInfo(rune.id))),
    cached(`rune-holders:${rune.id}`, 120_000, () => firstIndexer(indexers(), (i) => i.runeHolders(rune.id, 15))),
    prisma.runeEvent.groupBy({ by: ["kind"], where: { runeId: rune.id }, _count: true }),
  ]);
  const firstObserved = await prisma.block.findFirst({ orderBy: { height: "asc" }, select: { height: true } });
  return { rune, events, stats: stats.reverse(), enrichment, holders, eventCounts, indexedFrom: firstObserved?.height ?? null };
}

export async function runeEvents(opts: { kind?: string; runeId?: string; limit?: number; beforeHeight?: number }) {
  const where: Prisma.RuneEventWhereInput = {};
  if (opts.kind && ["ETCHING", "MINT", "TRANSFER", "BURN", "CENOTAPH"].includes(opts.kind)) where.kind = opts.kind as Prisma.RuneEventWhereInput["kind"];
  if (opts.runeId) where.runeId = opts.runeId;
  if (opts.beforeHeight) where.blockHeight = { lt: opts.beforeHeight };
  const items = await prisma.runeEvent.findMany({ where, orderBy: [{ blockHeight: "desc" }, { txIndex: "desc" }, { seq: "desc" }], take: Math.min(opts.limit ?? 40, 200), include: { rune: { select: { spacedName: true, symbol: true, divisibility: true } } } });
  return items;
}

// ───────────────────────────────────────────────────────────── Ordinals

export async function inscriptionBreakdown(windowBlocks = 12) {
  const w = await indexedWindow(windowBlocks);
  if (!w) return { window: null, total: 0, types: [], protocols: [] };
  const [types, protocols, total, bytes] = await Promise.all([
    prisma.$queryRaw<{ t: string | null; n: bigint }[]>`SELECT split_part(COALESCE("contentType", 'undeclared'), ';', 1) AS t, COUNT(*) AS n FROM "Inscription" WHERE "blockHeight" >= ${w.from} GROUP BY 1 ORDER BY 2 DESC LIMIT 8`,
    prisma.$queryRaw<{ p: string; op: string | null; n: bigint }[]>`SELECT protocol AS p, "protocolOp" AS op, COUNT(*) AS n FROM "Inscription" WHERE "blockHeight" >= ${w.from} AND protocol IS NOT NULL GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 8`,
    prisma.inscription.count({ where: { blockHeight: { gte: w.from } } }),
    prisma.inscription.aggregate({ where: { blockHeight: { gte: w.from } }, _sum: { contentLength: true } }),
  ]);
  return { window: w, total, bytes: bytes._sum.contentLength ?? 0, types: types.map((t) => ({ type: t.t ?? "undeclared", count: Number(t.n) })), protocols: protocols.map((p) => ({ protocol: p.p, op: p.op, count: Number(p.n) })) };
}

export async function listInscriptions(opts: { q?: string; type?: string; protocol?: string; height?: number; minBytes?: number; limit?: number; beforeHeight?: number; beforeId?: string }) {
  const where: Prisma.InscriptionWhereInput = {};
  if (opts.type) where.contentType = opts.type === "undeclared" ? null : { startsWith: opts.type };
  if (opts.protocol) where.protocol = opts.protocol.toLowerCase();
  if (opts.height !== undefined) where.blockHeight = opts.height;
  if (opts.minBytes) where.contentLength = { gte: opts.minBytes };
  const q = opts.q?.trim();
  if (q) {
    if (/^[0-9a-f]{64}(i\d+)?$/i.test(q)) where.id = { startsWith: q.toLowerCase() };
    else if (/^-?\d+$/.test(q)) where.number = Number(q);
    else where.OR = [{ protocolTick: { equals: q, mode: "insensitive" } }, { initialAddress: q }, { metaprotocol: { contains: q } }];
  }
  if (opts.beforeHeight !== undefined) where.AND = [{ OR: [{ blockHeight: { lt: opts.beforeHeight } }, { blockHeight: opts.beforeHeight, id: { lt: opts.beforeId ?? "" } }] }];
  const limit = Math.min(opts.limit ?? 40, 100);
  const items = await prisma.inscription.findMany({ where, orderBy: [{ blockHeight: "desc" }, { id: "desc" }], take: limit, omit: { content: true } });
  const last = items[items.length - 1];
  return { items, next: items.length === limit && last ? { beforeHeight: last.blockHeight, beforeId: last.id } : null };
}

export async function inscriptionDetail(id: string) {
  const ins = await prisma.inscription.findUnique({ where: { id }, omit: { content: true } });
  const idx = await cached(`ins-idx:${id}`, 120_000, () => firstIndexer(indexers(), (i) => i.inscription(id)));
  if (!ins) {
    // Not in Scribe's window: decode it straight from the reveal transaction.
    const m = id.match(/^([0-9a-f]{64})i(\d+)$/);
    if (!m) return null;
    const txHex = await sources().esplora.txHex(m[1]!).catch(() => null);
    if (!txHex) return null;
    const tx = parseTx(txHex);
    const env = parseEnvelopes(tx)[Number(m[2])];
    if (!env) return null;
    const status = await sources().esplora.txStatus(tx.txid);
    const proto = detectTextProtocol(env.contentType, env.body);
    return {
      inscription: {
        id,
        txid: tx.txid,
        index: Number(m[2]),
        input: env.input,
        blockHeight: status.blockHeight,
        contentType: env.contentType,
        contentEncoding: env.contentEncoding,
        contentLength: env.body?.length ?? 0,
        metaprotocol: env.metaprotocol,
        protocol: proto?.protocol ?? null,
        protocolOp: proto?.op ?? null,
        protocolTick: proto?.tick ?? null,
        parents: env.parents,
        delegate: env.delegate,
        pointer: env.pointer?.toString() ?? null,
        preview: env.body && env.contentType?.startsWith("text/") && !env.contentEncoding ? new TextDecoder().decode(env.body.subarray(0, 1024)) : null,
        time: status.blockTime ? new Date(status.blockTime * 1000) : null,
      },
      decodedLive: true,
      indexer: idx,
      hasStoredContent: false,
    };
  }
  const hasContent = await prisma.inscription.count({ where: { id, content: { not: null } } });
  return { inscription: ins, decodedLive: false, indexer: idx, hasStoredContent: hasContent > 0 };
}

// ───────────────────────────────────────────────────────────── Network

export async function networkPage() {
  const esplora = sources().esplora;
  const [now, blocks, history, recentTxs, indexed] = await Promise.all([
    networkNow(),
    measure(esplora.name, () => cached("recent-blocks", 20_000, () => esplora.recentBlocks())),
    prisma.networkSnapshot.findMany({ where: { takenAt: { gte: new Date(Date.now() - 24 * 3600_000) } }, orderBy: { takenAt: "asc" }, select: { takenAt: true, fastestFee: true, mempoolCount: true, mempoolVsize: true } }),
    measure(esplora.name, () => cached("mempool-recent", 15_000, () => esplora.recentMempoolTxs())),
    prisma.block.findMany({ orderBy: { height: "desc" }, take: 15, select: { height: true, runestones: true, etchings: true, inscriptions: true, mints: true } }),
  ]);
  const notable = await notableMovements(8);
  return { now, blocks, history, recentTxs, indexed, notable };
}

export async function notableMovements(limit = 10) {
  return prisma.notableTx.findMany({ orderBy: [{ blockHeight: "desc" }, { totalOutSats: "desc" }], take: limit });
}

export async function blockDetail(id: string) {
  const esplora = sources().esplora;
  let hash = id;
  if (/^\d+$/.test(id)) hash = await cached(`bh:${id}`, 30_000, () => esplora.blockHash(Number(id)));
  if (!/^[0-9a-f]{64}$/i.test(hash)) return null;
  const summary = await cached(`bs:${hash}`, 60_000, () => esplora.blockSummary(hash));
  const row = await prisma.block.findUnique({ where: { hash } });
  const [etchings, topRunes, inscriptionTypes, notable] = row
    ? await Promise.all([
        prisma.rune.findMany({ where: { etchingHeight: row.height, observedEtching: true }, orderBy: { id: "asc" }, take: 50 }),
        prisma.runeBlockStat.findMany({ where: { blockHeight: row.height }, orderBy: [{ mints: "desc" }, { transfers: "desc" }], take: 10, include: { rune: { select: { spacedName: true, symbol: true } } } }),
        prisma.$queryRaw<{ t: string | null; n: bigint }[]>`SELECT split_part(COALESCE("contentType", 'undeclared'), ';', 1) AS t, COUNT(*) AS n FROM "Inscription" WHERE "blockHeight" = ${row.height} GROUP BY 1 ORDER BY 2 DESC LIMIT 8`,
        prisma.notableTx.findMany({ where: { blockHeight: row.height } }),
      ])
    : [[], [], [], []];
  return { summary, indexed: row, etchings, topRunes, inscriptionTypes: inscriptionTypes.map((t) => ({ type: t.t ?? "undeclared", count: Number(t.n) })), notable };
}

export async function txDetail(txid: string) {
  const esplora = sources().esplora;
  const [tx, hex] = await Promise.all([cached(`tx:${txid}`, 15_000, () => esplora.tx(txid)), cached(`txhex:${txid}`, 300_000, () => esplora.txHex(txid))]);
  const parsed = parseTx(hex);
  const runestone = decipher(parsed);
  const envelopes = parseEnvelopes(parsed);
  // Rune ids such as 0:0 (the etching in this tx) depend on the tx's position in its block.
  let decoded: ReturnType<typeof runeEventsForTx> = null;
  let txIndex: number | null = null;
  if (runestone && tx.status.blockHeight !== null && tx.status.blockHash) {
    const ids = await cached(`txids:${tx.status.blockHash}`, 600_000, () => esplora.blockTxids(tx.status.blockHash!)).catch(() => null);
    const i = ids?.indexOf(txid) ?? -1;
    if (i >= 0) {
      txIndex = i;
      decoded = runeEventsForTx(parsed, i, tx.status.blockHeight);
    }
  }
  const storedEvents = await prisma.runeEvent.findMany({ where: { txid }, include: { rune: { select: { spacedName: true, divisibility: true, symbol: true } } }, orderBy: { seq: "asc" } });
  const runeIds = [...new Set((decoded?.events ?? []).map((e) => e.runeId).filter((x): x is string => !!x))];
  const runeMeta = await prisma.rune.findMany({ where: { id: { in: runeIds } }, select: { id: true, spacedName: true, divisibility: true, symbol: true } });
  return {
    tx,
    txIndex,
    runestone: runestone ? (JSON.parse(JSON.stringify(runestone, (_k, v) => (typeof v === "bigint" ? v.toString() : v))) as Record<string, unknown>) : null,
    runeEvents: decoded?.events ?? [],
    etching: decoded?.etching ?? null,
    runeMeta,
    envelopes: envelopes.map((e) => ({ id: e.id, input: e.input, contentType: e.contentType, contentLength: e.body?.length ?? 0, metaprotocol: e.metaprotocol, delegate: e.delegate, parents: e.parents, pointer: e.pointer?.toString() ?? null })),
    storedEvents,
  };
}

export async function addressDetail(address: string) {
  if (!isBitcoinAddress(address)) return null;
  const esplora = sources().esplora;
  const [summary, txs, runes] = await Promise.all([
    measure(esplora.name, () => cached(`addr:${address}`, 20_000, () => esplora.address(address))),
    measure(esplora.name, () => cached(`addrtx:${address}`, 20_000, () => esplora.addressTxs(address))),
    cached(`addr-runes:${address}`, 60_000, () => firstIndexer(indexers(), (i) => i.addressRunes(address))),
  ]);
  const inscriptions = await prisma.inscription.findMany({ where: { initialAddress: address }, orderBy: { blockHeight: "desc" }, take: 20, omit: { content: true } });
  return { address, summary, txs, runes, inscriptions };
}

// ───────────────────────────────────────────────────────────── Search

export type SearchResult = { type: string; label: string; href: string; detail?: string };

export async function search(qRaw: string): Promise<SearchResult[]> {
  const q = qRaw.trim();
  if (!q) return [];
  const out: SearchResult[] = [];
  if (/^\d{1,7}$/.test(q)) out.push({ type: "block", label: `Block ${Number(q).toLocaleString("en-US")}`, href: `/network/block/${q}` });
  if (/^[0-9a-f]{64}i\d+$/i.test(q)) out.push({ type: "inscription", label: `Inscription ${q.slice(0, 10)}…`, href: `/ordinals/${q.toLowerCase()}` });
  if (/^[0-9a-f]{64}$/i.test(q)) {
    const lower = q.toLowerCase();
    if (lower.startsWith("0000000000")) out.push({ type: "block", label: "Block by hash", href: `/network/block/${lower}` });
    out.push({ type: "transaction", label: `Transaction ${lower.slice(0, 10)}…`, href: `/network/tx/${lower}` });
  }
  if (/^\d+:\d+$/.test(q)) out.push({ type: "rune", label: `Rune ${q}`, href: `/runes/${encodeURIComponent(q)}` });
  if (isBitcoinAddress(q)) out.push({ type: "address", label: `Address ${q.slice(0, 12)}…`, href: `/network/address/${q}` });
  if (/^[a-z•.\s]{2,40}$/i.test(q)) {
    const runes = await prisma.rune.findMany({ where: { name: { contains: q.replace(/[•.\s]/g, "").toUpperCase() } }, orderBy: [{ mintsObserved: "desc" }], take: 6 });
    out.push(...runes.map((r) => ({ type: "rune", label: r.spacedName, href: `/runes/${encodeURIComponent(r.id)}`, detail: r.id })));
  }
  return out;
}

// ───────────────────────────────────────────────────────────── Treasury

export async function treasuryOverview() {
  const [wallets, policy, pending] = await Promise.all([
    prisma.treasuryWallet.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.treasuryPolicy.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} }),
    prisma.treasuryProposal.count({ where: { status: { in: ["PENDING_APPROVAL", "APPROVED"] } } }),
  ]);
  const known = wallets.filter((w) => w.balanceSats !== null);
  return {
    wallets,
    configured: wallets.length > 0,
    totalSats: known.length === wallets.length && wallets.length > 0 ? known.reduce((a, w) => a + Number(w.balanceSats), 0) : null,
    policy,
    pendingProposals: pending,
  };
}
