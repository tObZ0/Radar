/**
 * Read model shared by the web API, the AI analyst tools and the alert
 * evaluator. All figures come from indexed rows; time windows are anchored to
 * the latest indexed block (not wall-clock) so a lagging index never reports
 * a quiet market that is really just missing data.
 */
import { Prisma, prisma, type PrismaClient } from "@rune/db";
import { normalizeAddress, parseRuneId, parseSpacedName } from "@rune/protocol";
import { classifyWallet, type RuneFacts } from "./classify";
import { concentration, distributionBuckets, ratio, spike } from "./stats";

export type DB = PrismaClient;
const D = (d: Prisma.Decimal | null | undefined) => (d ? d.toFixed(0) : "0");
const B = (d: Prisma.Decimal | string | null | undefined) => (d === null || d === undefined ? 0n : BigInt(typeof d === "string" ? d : d.toFixed(0)));

export class NotFound extends Error {}
export class BadInput extends Error {}

// ───────────────────────────── shared shapes

export interface MarketInfo {
  source: string;
  priceSats: number | null;
  marketCapSats: number | null;
  volume24hSats: number | null;
  listings: number | null;
  fetchedAt: string;
  /** 24h price change when two quotes ~24h apart exist, else null */
  change24h: number | null;
}

export interface RuneSummary {
  id: string;
  number: number;
  name: string;
  spacedName: string;
  symbol: string | null;
  divisibility: number;
  block: number;
  etchedAt: string;
  etchingTx: string;
  premine: string;
  minted: string;
  burned: string;
  circulating: string;
  maxSupply: string;
  mints: string;
  cap: string | null;
  mintAmount: string | null;
  mintable: boolean;
  mintOpen: boolean | null;
  mintProgress: number | null;
  holders: number;
  txCount: number;
  lastActivity: number | null;
  turbo: boolean;
  cenotaph: boolean;
  complete: boolean;
  commitFunder: string | null;
  market: MarketInfo | null;
}

type RuneRow = Prisma.RuneGetPayload<object>;

export async function indexTip(db: DB = prisma) {
  const st = await db.indexerState.findUnique({ where: { id: "runes" } });
  if (!st) return null;
  const blk = st.height >= st.startHeight ? await db.block.findUnique({ where: { height: st.height } }) : null;
  return { ...st, time: blk?.time ?? null };
}

/** Anchor time for "last 24h" windows: the latest indexed block time. */
async function anchor(db: DB): Promise<{ height: number; time: Date }> {
  const t = await indexTip(db);
  if (!t || !t.time) return { height: t?.height ?? 0, time: new Date() };
  return { height: t.height, time: t.time };
}

function summarize(r: RuneRow, tipHeight: number, market: MarketInfo | null): RuneSummary {
  const cap = r.termsCap ? B(r.termsCap) : null;
  const mints = B(r.mints);
  const start = r.mintStart !== null ? Number(r.mintStart) : null;
  const end = r.mintEnd !== null ? Number(r.mintEnd) : null;
  const next = tipHeight + 1;
  const mintOpen = r.mintable ? (start === null || next >= start) && (end === null || next < end) && (cap === null ? false : mints < cap) : null;
  return {
    id: r.id,
    number: r.number,
    name: r.name,
    spacedName: r.spacedName,
    symbol: r.symbol,
    divisibility: r.divisibility,
    block: r.block,
    etchedAt: r.etchedAt.toISOString(),
    etchingTx: r.etchingTx,
    premine: D(r.premine),
    minted: D(r.minted),
    burned: D(r.burned),
    circulating: (B(r.minted) - B(r.burned)).toString(),
    maxSupply: D(r.maxSupply),
    mints: mints.toString(),
    cap: cap?.toString() ?? null,
    mintAmount: r.termsAmount ? D(r.termsAmount) : null,
    mintable: r.mintable,
    mintOpen,
    mintProgress: cap && cap > 0n ? Math.min(1, ratio(mints, cap)) : null,
    holders: r.holders,
    txCount: r.txCount,
    lastActivity: r.lastActivity,
    turbo: r.turbo,
    cenotaph: r.cenotaph,
    complete: r.complete,
    commitFunder: r.commitFunder,
    market,
  };
}

/** Latest market quote per rune (≤ 6h old) plus a 24h change when measurable. */
export async function marketFor(ids: string[], db: DB = prisma): Promise<Map<string, MarketInfo>> {
  const out = new Map<string, MarketInfo>();
  if (!ids.length) return out;
  const rows = await db.$queryRaw<
    { runeId: string; source: string; priceSats: number | null; marketCapSats: number | null; volume24hSats: number | null; listings: number | null; fetchedAt: Date; prev: number | null }[]
  >`
    SELECT DISTINCT ON (q."runeId") q."runeId", q.source, q."priceSats", q."marketCapSats", q."volume24hSats", q.listings, q."fetchedAt",
      (SELECT p."priceSats" FROM "MarketQuote" p WHERE p."runeId" = q."runeId" AND p.source = q.source
         AND p."fetchedAt" BETWEEN q."fetchedAt" - interval '26 hours' AND q."fetchedAt" - interval '22 hours'
         ORDER BY p."fetchedAt" DESC LIMIT 1) AS prev
    FROM "MarketQuote" q
    WHERE q."runeId" = ANY(${ids}::text[]) AND q."fetchedAt" > now() - interval '6 hours'
    ORDER BY q."runeId", q."fetchedAt" DESC`;
  for (const r of rows)
    out.set(r.runeId, {
      source: r.source,
      priceSats: r.priceSats,
      marketCapSats: r.marketCapSats,
      volume24hSats: r.volume24hSats,
      listings: r.listings,
      fetchedAt: r.fetchedAt.toISOString(),
      change24h: r.prev && r.priceSats ? r.priceSats / r.prev - 1 : null,
    });
  return out;
}

async function summaries(rows: RuneRow[], db: DB): Promise<RuneSummary[]> {
  const tip = (await indexTip(db))?.height ?? 0;
  const m = await marketFor(rows.map((r) => r.id), db);
  return rows.map((r) => summarize(r, tip, m.get(r.id) ?? null));
}

export async function latestBtcPrice(db: DB = prisma) {
  const p = await db.btcPrice.findFirst({ orderBy: { at: "desc" } });
  return p ? { usd: p.usd, at: p.at.toISOString(), source: p.source } : null;
}

// ───────────────────────────── resolution & search

export async function resolveRune(ref: string, db: DB = prisma): Promise<RuneRow> {
  const r = ref.trim();
  if (parseRuneId(r)) {
    const row = await db.rune.findUnique({ where: { id: r } });
    if (row) return row;
  } else {
    let name: string;
    try {
      name = parseSpacedName(r).name;
    } catch {
      throw new BadInput(`"${ref}" is not a rune id (block:tx) or rune name`);
    }
    const row = await db.rune.findUnique({ where: { name } });
    if (row) return row;
  }
  throw new NotFound(`Rune ${ref} is not in the index`);
}

export function validateAddress(a: string): string {
  const n = normalizeAddress(a, (process.env.BITCOIN_NETWORK as "mainnet") || "mainnet");
  if (!n) throw new BadInput("Not a valid Bitcoin address for this network");
  return n;
}

export async function search(q: string, db: DB = prisma) {
  const s = q.trim();
  const results: { type: "rune" | "wallet" | "tx"; id: string; label: string; sub?: string }[] = [];
  if (!s) return results;
  if (/^[0-9a-fA-F]{64}$/.test(s)) {
    const t = await db.runeTx.findFirst({ where: { txid: s.toLowerCase() } });
    results.push({ type: "tx", id: s.toLowerCase(), label: `Transaction ${s.slice(0, 10)}…`, sub: t ? `Block ${t.height}` : "No rune activity indexed" });
    return results;
  }
  const addr = normalizeAddress(s, (process.env.BITCOIN_NETWORK as "mainnet") || "mainnet");
  if (addr) {
    results.push({ type: "wallet", id: addr, label: addr, sub: "Bitcoin address" });
    return results;
  }
  if (parseRuneId(s)) {
    const r = await db.rune.findUnique({ where: { id: s } });
    if (r) results.push({ type: "rune", id: r.id, label: r.spacedName, sub: r.id });
    return results;
  }
  const letters = s.toUpperCase().replace(/[^A-Z]/g, "");
  if (!letters) return results;
  const rows = await db.$queryRaw<{ id: string; spacedName: string; symbol: string | null; holders: number }[]>`
    SELECT id, "spacedName", symbol, holders FROM "Rune"
    WHERE name LIKE ${letters + "%"} OR name LIKE ${"%" + letters + "%"}
    ORDER BY (name = ${letters}) DESC, (name LIKE ${letters + "%"}) DESC, holders DESC, "txCount" DESC LIMIT 12`;
  for (const r of rows) results.push({ type: "rune", id: r.id, label: r.spacedName, sub: `${r.id}${r.symbol ? " · " + r.symbol : ""} · ${r.holders} holders` });
  return results;
}

// ───────────────────────────── explorer

export const RUNE_SORTS = ["recent", "holders", "volume", "supply", "active", "trending", "distributed"] as const;
export type RuneSort = (typeof RUNE_SORTS)[number];

export interface RuneListParams {
  sort: RuneSort;
  q?: string;
  mintable?: boolean;
  complete?: boolean;
  limit: number;
  offset: number;
}

/** Explorer listing. Activity sorts rank by indexed onchain activity in the last 24h of indexed blocks. */
export async function listRunes(p: RuneListParams, db: DB = prisma) {
  const a = await anchor(db);
  const since = new Date(a.time.getTime() - 24 * 3600_000);
  const where: Prisma.Sql[] = [Prisma.sql`TRUE`];
  if (p.q) {
    const letters = p.q.toUpperCase().replace(/[^A-Z]/g, "");
    if (parseRuneId(p.q.trim())) where.push(Prisma.sql`r.id = ${p.q.trim()}`);
    else if (letters) where.push(Prisma.sql`r.name LIKE ${"%" + letters + "%"}`);
  }
  if (p.mintable !== undefined) where.push(Prisma.sql`r.mintable = ${p.mintable}`);
  if (p.complete !== undefined) where.push(Prisma.sql`r.complete = ${p.complete}`);
  const w = Prisma.join(where, " AND ");

  // activity aggregates (last 24h, by indexed block time)
  const act = Prisma.sql`
    LEFT JOIN (SELECT "runeId", count(*)::int AS txs, sum(moved) AS moved, count(*) FILTER (WHERE "isMint")::int AS mints,
               count(*) FILTER (WHERE senders > 0 AND receivers > 1)::int AS fanout
               FROM "RuneTx" WHERE time > ${since} GROUP BY "runeId") a ON a."runeId" = r.id
    LEFT JOIN (SELECT "runeId", count(*)::int AS txs FROM "RuneTx" WHERE time > ${new Date(since.getTime() - 24 * 3600_000)} AND time <= ${since} GROUP BY "runeId") b ON b."runeId" = r.id`;
  const order: Record<RuneSort, Prisma.Sql> = {
    recent: Prisma.sql`r.block DESC, r."txIndex" DESC`,
    holders: Prisma.sql`r.holders DESC, r."txCount" DESC`,
    volume: Prisma.sql`COALESCE(a.moved / NULLIF(r.minted, 0), 0) DESC, a.txs DESC NULLS LAST`,
    supply: Prisma.sql`(r."maxSupply" / power(10::numeric, r.divisibility)) DESC`,
    active: Prisma.sql`COALESCE(a.txs, 0) DESC, r."txCount" DESC`,
    trending: Prisma.sql`(COALESCE(a.txs, 0)::float / (COALESCE(b.txs, 0) + 3)) DESC, COALESCE(a.txs, 0) DESC`,
    distributed: Prisma.sql`COALESCE(a.fanout, 0) DESC, COALESCE(a.txs, 0) DESC`,
  };
  const rows = await db.$queryRaw<(RuneRow & { a_txs: number | null; a_moved: Prisma.Decimal | null; a_mints: number | null; b_txs: number | null })[]>`
    SELECT r.*, a.txs AS a_txs, a.moved AS a_moved, a.mints AS a_mints, b.txs AS b_txs FROM "Rune" r ${act}
    WHERE ${w} ORDER BY ${order[p.sort]} LIMIT ${p.limit} OFFSET ${p.offset}`;
  const total = (await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM "Rune" r WHERE ${w}`)[0]!.n;
  const sums = await summaries(rows, db);
  return {
    total: Number(total),
    window: { from: since.toISOString(), to: a.time.toISOString(), height: a.height },
    items: sums.map((s, i) => {
      const r = rows[i]!;
      return { ...s, activity24h: { txs: r.a_txs ?? 0, moved: D(r.a_moved), mints: r.a_mints ?? 0, prevTxs: r.b_txs ?? 0 } };
    }),
  };
}

export async function getRune(ref: string, db: DB = prisma) {
  const r = await resolveRune(ref, db);
  const [s] = await summaries([r], db);
  const balances = (await db.holding.findMany({ where: { runeId: r.id, balance: { gt: 0 } }, select: { balance: true } })).map((h) => B(h.balance));
  const circ = B(r.minted) - B(r.burned);
  const conc = concentration(balances);
  const snaps = await db.holderSnapshot.findMany({ where: { runeId: r.id }, orderBy: { height: "asc" }, take: 500 });
  const btc = await latestBtcPrice(db);
  return {
    rune: s!,
    terms: {
      amount: r.termsAmount ? D(r.termsAmount) : null,
      cap: r.termsCap ? D(r.termsCap) : null,
      heightStart: r.heightStart?.toString() ?? null,
      heightEnd: r.heightEnd?.toString() ?? null,
      offsetStart: r.offsetStart?.toString() ?? null,
      offsetEnd: r.offsetEnd?.toString() ?? null,
      mintStart: r.mintStart?.toString() ?? null,
      mintEnd: r.mintEnd?.toString() ?? null,
    },
    commitTx: r.commitTx,
    concentration: conc,
    distribution: distributionBuckets(balances, circ > 0n ? circ : 1n),
    snapshots: snaps.map((x) => ({ height: x.height, holders: x.holders, top10Share: x.top10Share, gini: x.gini, takenAt: x.takenAt.toISOString() })),
    btcUsd: btc,
  };
}

export async function runeHolders(ref: string, limit = 50, offset = 0, db: DB = prisma) {
  const r = await resolveRune(ref, db);
  const circ = B(r.minted) - B(r.burned);
  const rows = await db.holding.findMany({ where: { runeId: r.id, balance: { gt: 0 } }, orderBy: [{ balance: "desc" }, { owner: "asc" }], take: limit, skip: offset });
  return {
    rune: { id: r.id, spacedName: r.spacedName, divisibility: r.divisibility, symbol: r.symbol, complete: r.complete },
    total: r.holders,
    items: rows.map((h, i) => ({
      rank: offset + i + 1,
      owner: h.owner,
      balance: D(h.balance),
      share: circ > 0n ? ratio(B(h.balance), circ) : 0,
      firstHeight: h.firstHeight,
      lastHeight: h.lastHeight,
      txCount: h.txCount,
    })),
  };
}

export interface ActivityItem {
  txid: string;
  runeId: string;
  spacedName: string;
  divisibility: number;
  symbol: string | null;
  height: number;
  time: string;
  kind: "etch" | "mint" | "burn" | "transfer";
  artifact: string;
  minted: string;
  premine: string;
  burned: string;
  moved: string;
  shareOfSupply: number;
  senders: number;
  receivers: number;
  deltas: { owner: string; delta: string }[];
}

async function decorate(rows: Prisma.RuneTxGetPayload<object>[], db: DB, withDeltas = true): Promise<ActivityItem[]> {
  if (!rows.length) return [];
  const runeIds = [...new Set(rows.map((r) => r.runeId))];
  const runes = new Map((await db.rune.findMany({ where: { id: { in: runeIds } } })).map((r) => [r.id, r]));
  const deltas = withDeltas
    ? await db.addressDelta.findMany({ where: { OR: rows.map((r) => ({ txid: r.txid, runeId: r.runeId })) }, orderBy: { delta: "asc" } })
    : [];
  return rows.map((t) => {
    const r = runes.get(t.runeId)!;
    const circ = B(r.minted) - B(r.burned);
    const kind = t.isEtching ? "etch" : t.isMint ? "mint" : B(t.burned) > 0n && B(t.moved) === 0n ? "burn" : "transfer";
    return {
      txid: t.txid,
      runeId: t.runeId,
      spacedName: r.spacedName,
      divisibility: r.divisibility,
      symbol: r.symbol,
      height: t.height,
      time: t.time.toISOString(),
      kind,
      artifact: t.artifact,
      minted: D(t.minted),
      premine: D(t.premine),
      burned: D(t.burned),
      moved: D(t.moved),
      shareOfSupply: circ > 0n ? ratio(B(t.moved), circ) : 0,
      senders: t.senders,
      receivers: t.receivers,
      deltas: deltas.filter((d) => d.txid === t.txid && d.runeId === t.runeId).map((d) => ({ owner: d.owner, delta: D(d.delta) })),
    };
  });
}


/** Keyset cursor "height:txIndex" for feeds ordered by (height desc, txIndex desc). */
function beforeCursor(before: string | undefined): { OR: object[] } | null {
  if (!before) return null;
  const m = /^(\d+):(\d+)$/.exec(before);
  if (!m) throw new BadInput("cursor must be height:txIndex");
  const h = Number(m[1]), i = Number(m[2]);
  return { OR: [{ height: { lt: h } }, { height: h, txIndex: { lt: i } }] };
}

export async function runeActivity(ref: string, o: { kind?: "transfer" | "mint" | "etch" | "burn"; limit: number; before?: string }, db: DB = prisma) {
  const r = await resolveRune(ref, db);
  const where: Prisma.RuneTxWhereInput = { runeId: r.id, ...beforeCursor(o.before) };
  if (o.kind === "mint") where.isMint = true;
  if (o.kind === "etch") where.isEtching = true;
  if (o.kind === "burn") where.burned = { gt: 0 };
  if (o.kind === "transfer") Object.assign(where, { isMint: false, isEtching: false, moved: { gt: 0 } });
  const rows = await db.runeTx.findMany({ where, orderBy: [{ height: "desc" }, { txIndex: "desc" }], take: o.limit });
  return { items: await decorate(rows, db), nextBefore: rows.length === o.limit ? `${rows.at(-1)!.height}:${rows.at(-1)!.txIndex}` : null };
}

/** Hourly (≤ 7 days) or daily series of onchain activity for one rune or the whole index. */
export async function activitySeries(o: { runeId?: string; bucket: "hour" | "day"; points: number }, db: DB = prisma) {
  const a = await anchor(db);
  const span = o.bucket === "hour" ? 3600_000 : 86_400_000;
  const since = new Date(a.time.getTime() - span * o.points);
  const filter = o.runeId ? Prisma.sql`AND "runeId" = ${o.runeId}` : Prisma.empty;
  const dfilter = o.runeId ? Prisma.sql`AND "runeId" = ${o.runeId}` : Prisma.empty;
  const rows = await db.$queryRaw<{ t: Date; txs: number; mints: number; etchings: number; transfers: number; moved: Prisma.Decimal | null; wallets: number | null }[]>`
    WITH tx AS (
      SELECT date_trunc(${o.bucket}, time) AS t, count(DISTINCT txid)::int AS txs,
        count(*) FILTER (WHERE "isMint")::int AS mints, count(*) FILTER (WHERE "isEtching")::int AS etchings,
        count(*) FILTER (WHERE NOT "isMint" AND NOT "isEtching" AND moved > 0)::int AS transfers, sum(moved) AS moved
      FROM "RuneTx" WHERE time > ${since} ${filter} GROUP BY 1
    ), w AS (
      SELECT date_trunc(${o.bucket}, time) AS t, count(DISTINCT owner)::int AS wallets
      FROM "AddressDelta" WHERE time > ${since} ${dfilter} GROUP BY 1
    )
    SELECT tx.*, w.wallets FROM tx LEFT JOIN w ON w.t = tx.t ORDER BY tx.t`;
  return { bucket: o.bucket, from: since.toISOString(), to: a.time.toISOString(), points: rows.map((r) => ({ t: r.t.toISOString(), txs: r.txs, mints: r.mints, etchings: r.etchings, transfers: r.transfers, moved: D(r.moved), wallets: r.wallets ?? 0 })) };
}

// ───────────────────────────── overview

export async function overview(db: DB = prisma) {
  const tip = await indexTip(db);
  const a = await anchor(db);
  const since = new Date(a.time.getTime() - 24 * 3600_000);
  const [totals] = await db.$queryRaw<{ runes: number; etchings24h: number; complete: number }[]>`
    SELECT count(*)::int AS runes, count(*) FILTER (WHERE "etchedAt" > ${since})::int AS etchings24h, count(*) FILTER (WHERE complete)::int AS complete FROM "Rune"`;
  const [act] = await db.$queryRaw<{ txs: number; mints: number; transfers: number }[]>`
    SELECT count(DISTINCT txid)::int AS txs, count(*) FILTER (WHERE "isMint")::int AS mints,
      count(*) FILTER (WHERE NOT "isMint" AND NOT "isEtching" AND moved > 0)::int AS transfers FROM "RuneTx" WHERE time > ${since}`;
  const [wallets] = await db.$queryRaw<{ n: number }[]>`SELECT count(DISTINCT owner)::int AS n FROM "AddressDelta" WHERE time > ${since}`;
  const [mkt] = await db.$queryRaw<{ cap: number | null; vol: number | null; n: number }[]>`
    SELECT sum("marketCapSats") AS cap, sum("volume24hSats") AS vol, count(*)::int AS n FROM (
      SELECT DISTINCT ON ("runeId") "marketCapSats", "volume24hSats" FROM "MarketQuote" WHERE "fetchedAt" > now() - interval '6 hours' ORDER BY "runeId", "fetchedAt" DESC) q`;
  const btc = await latestBtcPrice(db);
  return {
    index: tip ? { height: tip.height, mode: tip.mode, startHeight: tip.startHeight, time: tip.time?.toISOString() ?? null, network: tip.network } : null,
    window: { from: since.toISOString(), to: a.time.toISOString() },
    totals: {
      runes: totals?.runes ?? 0,
      completeRunes: totals?.complete ?? 0,
      etchings24h: totals?.etchings24h ?? 0,
      runeTxs24h: act?.txs ?? 0,
      mints24h: act?.mints ?? 0,
      transfers24h: act?.transfers ?? 0,
      activeWallets24h: wallets?.n ?? 0,
    },
    market: mkt && mkt.n > 0 ? { marketCapSats: mkt.cap, volume24hSats: mkt.vol, quotedRunes: mkt.n } : null,
    btcUsd: btc,
  };
}

export async function trending(limit = 10, db: DB = prisma) {
  return (await listRunes({ sort: "trending", limit, offset: 0 }, db)).items.filter((r) => r.activity24h.txs > 0);
}

/** Gainers/losers need two market quotes ~24h apart; otherwise reports why it is unavailable. */
export async function movers(db: DB = prisma) {
  const ids = (await db.$queryRaw<{ runeId: string }[]>`SELECT DISTINCT "runeId" FROM "MarketQuote" WHERE "fetchedAt" > now() - interval '6 hours'`).map((r) => r.runeId);
  const m = await marketFor(ids, db);
  const withChange = [...m.entries()].filter(([, v]) => v.change24h !== null);
  if (!withChange.length) return { available: false as const, reason: ids.length ? "Fewer than 24 hours of market history collected so far." : "No market data provider is returning quotes." };
  const runes = new Map((await db.rune.findMany({ where: { id: { in: withChange.map(([k]) => k) } } })).map((r) => [r.id, r]));
  const rows = withChange.map(([id, v]) => ({ id, spacedName: runes.get(id)?.spacedName ?? id, symbol: runes.get(id)?.symbol ?? null, change24h: v.change24h!, priceSats: v.priceSats }));
  rows.sort((x, y) => y.change24h - x.change24h);
  return { available: true as const, gainers: rows.filter((r) => r.change24h > 0).slice(0, 8), losers: rows.filter((r) => r.change24h < 0).reverse().slice(0, 8) };
}

/** Largest movements by share of the rune's circulating supply (excludes mints and etchings). */
export async function largestTransfers(o: { runeId?: string; hours: number; limit: number; minShare?: number; minHolders?: number }, db: DB = prisma) {
  const a = await anchor(db);
  const since = new Date(a.time.getTime() - o.hours * 3600_000);
  const rf = o.runeId ? Prisma.sql`AND t."runeId" = ${o.runeId}` : Prisma.empty;
  const rows = await db.$queryRaw<Prisma.RuneTxGetPayload<object>[]>`
    SELECT t.* FROM "RuneTx" t JOIN "Rune" r ON r.id = t."runeId"
    WHERE t.time > ${since} AND NOT t."isMint" AND NOT t."isEtching" AND t.moved > 0 AND t.senders > 0 ${rf}
      AND t.moved >= (r.minted - r.burned) * ${o.minShare ?? 0} AND r.holders >= ${o.minHolders ?? 0}
    ORDER BY t.moved / NULLIF(r.minted - r.burned, 0) DESC NULLS LAST LIMIT ${o.limit}`;
  return { window: { from: since.toISOString(), to: a.time.toISOString() }, items: await decorate(rows, db) };
}

export async function latestEtchings(o: { limit: number; before?: string; q?: string; mintable?: boolean }, db: DB = prisma) {
  const tip = await indexTip(db);
  const where: Prisma.RuneWhereInput = { block: { gt: 1 } };
  if (o.before) {
    const [b, t] = o.before.split(":").map(Number);
    where.OR = [{ block: { lt: b } }, { block: b, txIndex: { lt: t } }];
  }
  if (o.q) where.name = { contains: o.q.toUpperCase().replace(/[^A-Z]/g, "") };
  if (o.mintable !== undefined) where.mintable = o.mintable;
  const rows = await db.rune.findMany({ where, orderBy: [{ block: "desc" }, { txIndex: "desc" }], take: o.limit });
  const s = await summaries(rows, db);
  return {
    tip: tip?.height ?? null,
    items: s.map((x) => ({ ...x, confirmations: tip ? tip.height - x.block + 1 : null })),
    nextBefore: rows.length === o.limit ? `${rows.at(-1)!.block}:${rows.at(-1)!.txIndex}` : null,
  };
}

// ───────────────────────────── transactions

export async function txDetail(txid: string, db: DB = prisma) {
  if (!/^[0-9a-f]{64}$/.test(txid)) throw new BadInput("txid must be 64 hex characters");
  const rows = await db.runeTx.findMany({ where: { txid } });
  if (!rows.length) throw new NotFound("No rune activity indexed for this transaction");
  const tip = await indexTip(db);
  return { txid, height: rows[0]!.height, time: rows[0]!.time.toISOString(), confirmations: tip ? tip.height - rows[0]!.height + 1 : null, runes: await decorate(rows, db) };
}

// ───────────────────────────── wallets

export async function walletProfile(address: string, db: DB = prisma) {
  const owner = validateAddress(address);
  const tip = await indexTip(db);
  const holdings = await db.holding.findMany({ where: { owner } });
  const runeIds = holdings.map((h) => h.runeId);
  const runes = new Map((await db.rune.findMany({ where: { id: { in: runeIds } } })).map((r) => [r.id, r]));
  const market = await marketFor(runeIds, db);
  const btc = await latestBtcPrice(db);

  // ranks among holders (by balance) and receive order
  const ranks = runeIds.length
    ? await db.$queryRaw<{ runeId: string; rank: number; recv: number | null }[]>`
      SELECT h."runeId",
        (SELECT count(*)::int + 1 FROM "Holding" x WHERE x."runeId" = h."runeId" AND x.balance > h.balance) AS rank,
        (SELECT count(*)::int + 1 FROM "Holding" y WHERE y."runeId" = h."runeId" AND (y."firstHeight" < h."firstHeight")) AS recv
      FROM "Holding" h WHERE h.owner = ${owner}`
    : [];
  const rankMap = new Map(ranks.map((r) => [r.runeId, r]));

  const events = await db.addressDelta.findMany({ where: { owner }, orderBy: [{ height: "asc" }, { txIndex: "asc" }], take: 20000 });
  const facts = new Map<string, RuneFacts>();
  for (const r of runes.values()) facts.set(r.id, { id: r.id, spacedName: r.spacedName, block: r.block, circulating: B(r.minted) - B(r.burned), holders: r.holders, complete: r.complete });
  const classification = classifyWallet({
    address: owner,
    events: events.map((e) => ({ txid: e.txid, runeId: e.runeId, height: e.height, delta: B(e.delta) })),
    positions: holdings.map((h) => ({ runeId: h.runeId, balance: B(h.balance), rank: B(h.balance) > 0n ? (rankMap.get(h.runeId)?.rank ?? null) : null, receiveRank: rankMap.get(h.runeId)?.recv ?? null })),
    runes: facts,
    tip: tip?.height ?? 0,
    indexStart: tip?.startHeight ?? 0,
  });

  // positions & value
  let valueSats = 0, valuedPositions = 0;
  const positions = holdings
    .filter((h) => B(h.balance) > 0n)
    .map((h) => {
      const r = runes.get(h.runeId)!;
      const m = market.get(h.runeId) ?? null;
      const whole = Number(D(h.balance)) / 10 ** r.divisibility;
      const value = m?.priceSats != null ? whole * m.priceSats : null;
      if (value !== null) { valueSats += value; valuedPositions++; }
      const circ = B(r.minted) - B(r.burned);
      return {
        runeId: h.runeId, spacedName: r.spacedName, symbol: r.symbol, divisibility: r.divisibility, complete: r.complete,
        balance: D(h.balance), share: circ > 0n ? ratio(B(h.balance), circ) : 0, rank: rankMap.get(h.runeId)?.rank ?? null,
        firstHeight: h.firstHeight, lastHeight: h.lastHeight, txCount: h.txCount, valueSats: value, priceSats: m?.priceSats ?? null,
      };
    })
    .sort((a, b) => (b.valueSats ?? -1) - (a.valueSats ?? -1) || b.share - a.share);

  // acquisition / disposal summaries per rune
  const flows = new Map<string, { in: bigint; out: bigint; inTx: number; outTx: number; first: number; last: number }>();
  for (const e of events) {
    const f = flows.get(e.runeId) ?? { in: 0n, out: 0n, inTx: 0, outTx: 0, first: e.height, last: e.height };
    const d = B(e.delta);
    if (d > 0n) { f.in += d; f.inTx++; } else { f.out -= d; f.outTx++; }
    f.last = e.height;
    flows.set(e.runeId, f);
  }
  // daily timeline
  const timeline = new Map<string, { inflows: number; outflows: number; txs: Set<string> }>();
  for (const e of events) {
    const day = e.time.toISOString().slice(0, 10);
    const t = timeline.get(day) ?? { inflows: 0, outflows: 0, txs: new Set() };
    if (B(e.delta) > 0n) t.inflows++; else t.outflows++;
    t.txs.add(e.txid);
    timeline.set(day, t);
  }

  const pnl = await walletPnl(owner, events, runes, db);

  return {
    address: owner,
    index: tip ? { height: tip.height, startHeight: tip.startHeight, mode: tip.mode } : null,
    summary: {
      runesHeld: positions.length,
      runesTouched: flows.size,
      txCount: classification.metrics.txCount,
      firstSeen: classification.metrics.firstSeen,
      lastSeen: classification.metrics.lastSeen,
      portfolio: valuedPositions ? { valueSats, valueUsd: btc ? (valueSats / 1e8) * btc.usd : null, valuedPositions, unvaluedPositions: positions.length - valuedPositions } : null,
    },
    positions,
    flows: [...flows.entries()].map(([runeId, f]) => {
      const r = runes.get(runeId)!;
      return { runeId, spacedName: r.spacedName, divisibility: r.divisibility, symbol: r.symbol, acquired: f.in.toString(), disposed: f.out.toString(), inTxs: f.inTx, outTxs: f.outTx, firstHeight: f.first, lastHeight: f.last };
    }),
    timeline: [...timeline.entries()].map(([day, t]) => ({ day, inflows: t.inflows, outflows: t.outflows, txs: t.txs.size })),
    classification,
    performance: pnl,
    partialCoverage: positions.some((p) => !p.complete) || (tip?.mode === "window"),
  };
}

/**
 * Realized/unrealized estimates only where a market quote exists within 6h of
 * both legs. Never extrapolates prices; reports coverage instead.
 */
async function walletPnl(owner: string, events: Prisma.AddressDeltaGetPayload<object>[], runes: Map<string, RuneRow>, db: DB) {
  const ids = [...new Set(events.map((e) => e.runeId))];
  if (!ids.length) return { available: false as const, reason: "No rune activity indexed for this wallet." };
  const quotes = await db.marketQuote.findMany({ where: { runeId: { in: ids }, priceSats: { not: null } }, orderBy: { fetchedAt: "asc" }, select: { runeId: true, priceSats: true, fetchedAt: true } });
  if (!quotes.length) return { available: false as const, reason: "No historical market prices for this wallet's runes." };
  const near = (runeId: string, t: Date) => {
    let best: (typeof quotes)[number] | null = null;
    for (const q of quotes) if (q.runeId === runeId && Math.abs(q.fetchedAt.getTime() - t.getTime()) <= 6 * 3600_000 && (!best || Math.abs(q.fetchedAt.getTime() - t.getTime()) < Math.abs(best.fetchedAt.getTime() - t.getTime()))) best = q;
    return best?.priceSats ?? null;
  };
  let costSats = 0, proceedsSats = 0, priced = 0, unpriced = 0;
  for (const e of events) {
    const r = runes.get(e.runeId);
    if (!r) continue;
    const p = near(e.runeId, e.time);
    if (p === null) { unpriced++; continue; }
    priced++;
    const whole = Number(D(e.delta)) / 10 ** r.divisibility;
    if (whole > 0) costSats += whole * p; else proceedsSats += -whole * p;
  }
  if (!priced) return { available: false as const, reason: "None of this wallet's transactions fall within 6 hours of a recorded market quote." };
  return { available: true as const, pricedEvents: priced, unpricedEvents: unpriced, inflowValueSats: costSats, outflowValueSats: proceedsSats, note: "Values each transfer at the nearest recorded market quote (±6h). Transfers are not necessarily trades." };
}

export async function walletActivity(address: string, o: { limit: number; before?: string; runeId?: string }, db: DB = prisma) {
  const owner = validateAddress(address);
  const where: Prisma.AddressDeltaWhereInput = { owner, ...beforeCursor(o.before) };
  if (o.runeId) where.runeId = o.runeId;
  const ds = await db.addressDelta.findMany({ where, orderBy: [{ height: "desc" }, { txIndex: "desc" }], take: o.limit });
  if (!ds.length) return { items: [], nextBefore: null };
  const txs = await db.runeTx.findMany({ where: { OR: ds.map((d) => ({ txid: d.txid, runeId: d.runeId })) } });
  const items = await decorate(txs, db);
  const byKey = new Map(items.map((i) => [`${i.txid}:${i.runeId}`, i]));
  return {
    items: ds.map((d) => ({ ...byKey.get(`${d.txid}:${d.runeId}`)!, ownDelta: D(d.delta) })),
    nextBefore: ds.length === o.limit ? `${ds.at(-1)!.height}:${ds.at(-1)!.txIndex}` : null,
  };
}

// ───────────────────────────── smart money & accumulation

/** Wallets with the largest net change in a rune (or across runes, by share of supply) over a window. */
export async function netFlows(o: { runeId?: string; hours: number; limit: number; direction: "in" | "out" }, db: DB = prisma) {
  const a = await anchor(db);
  const since = new Date(a.time.getTime() - o.hours * 3600_000);
  const rf = o.runeId ? Prisma.sql`AND d."runeId" = ${o.runeId}` : Prisma.empty;
  const dir = o.direction === "in" ? Prisma.sql`> 0` : Prisma.sql`< 0`;
  const order = o.direction === "in" ? Prisma.sql`DESC` : Prisma.sql`ASC`;
  const rows = await db.$queryRaw<{ owner: string; runeId: string; net: Prisma.Decimal; txs: number; share: number; balance: Prisma.Decimal | null; lastTx: string }[]>`
    SELECT d.owner, d."runeId", sum(d.delta) AS net, count(*)::int AS txs,
      (sum(d.delta) / NULLIF(max(r.minted - r.burned), 0))::float AS share,
      max(h.balance) AS balance, (array_agg(d.txid ORDER BY d.height DESC))[1] AS "lastTx"
    FROM "AddressDelta" d JOIN "Rune" r ON r.id = d."runeId" LEFT JOIN "Holding" h ON h.owner = d.owner AND h."runeId" = d."runeId"
    WHERE d.time > ${since} ${rf}
    GROUP BY d.owner, d."runeId" HAVING sum(d.delta) ${dir}
    ORDER BY share ${order} NULLS LAST LIMIT ${o.limit}`;
  const runes = new Map((await db.rune.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.runeId))] } } })).map((r) => [r.id, r]));
  return {
    window: { from: since.toISOString(), to: a.time.toISOString() },
    items: rows.map((r) => ({ owner: r.owner, runeId: r.runeId, spacedName: runes.get(r.runeId)?.spacedName ?? r.runeId, divisibility: runes.get(r.runeId)?.divisibility ?? 0, net: D(r.net), txs: r.txs, share: r.share ?? 0, balance: D(r.balance), lastTx: r.lastTx })),
  };
}

/**
 * Smart-money candidates: wallets that entered runes early (first day / first
 * 50 receivers) where the rune subsequently gained holders. Measured
 * adoption, not profit: profitability is only reported when price history exists.
 */
export async function smartMoney(o: { limit: number; minEarly?: number }, db: DB = prisma) {
  const rows = await db.$queryRaw<{ owner: string; early: number; runes: string[]; avgHolders: number; holdingNow: number; firstTxs: string[] }[]>`
    WITH firsts AS (
      SELECT d.owner, d."runeId", min(d.height) AS h, (array_agg(d.txid ORDER BY d.height))[1] AS txid
      FROM "AddressDelta" d WHERE d.delta > 0 GROUP BY d.owner, d."runeId"
    ), ranked AS (
      SELECT f.*, r.block, r.holders, r."spacedName",
        rank() OVER (PARTITION BY f."runeId" ORDER BY f.h) AS rcv
      FROM firsts f JOIN "Rune" r ON r.id = f."runeId" WHERE r.complete AND r.id <> '1:0'
    )
    SELECT x.owner, count(*)::int AS early, array_agg(x."spacedName" ORDER BY x.holders DESC) AS runes,
      avg(x.holders)::float AS "avgHolders",
      count(*) FILTER (WHERE COALESCE(h.balance, 0) > 0)::int AS "holdingNow",
      array_agg(x.txid ORDER BY x.holders DESC) AS "firstTxs"
    FROM ranked x LEFT JOIN "Holding" h ON h.owner = x.owner AND h."runeId" = x."runeId"
    WHERE (x.h - x.block <= 144 OR x.rcv <= 50) AND x.holders >= 25
    GROUP BY x.owner HAVING count(*) >= ${o.minEarly ?? 2}
    ORDER BY count(*) DESC, avg(x.holders) DESC LIMIT ${o.limit}`;
  return {
    criteria: "Entered ≥2 fully-indexed runes within 144 blocks of etching or as one of the first 50 receivers, where the rune now has ≥25 holders.",
    items: rows.map((r) => ({ owner: r.owner, earlyEntries: r.early, runes: r.runes.slice(0, 6), avgHoldersOfRunes: Math.round(r.avgHolders), stillHolding: r.holdingNow, evidenceTxs: r.firstTxs.slice(0, 6) })),
  };
}

/** Per-rune spike detection over hourly tx counts against a trailing baseline. */
export async function unusualActivity(o: { hours: number; baselineHours: number; minTxs: number; limit: number }, db: DB = prisma) {
  const a = await anchor(db);
  const since = new Date(a.time.getTime() - (o.hours + o.baselineHours) * 3600_000);
  const cut = new Date(a.time.getTime() - o.hours * 3600_000);
  const rows = await db.$queryRaw<{ runeId: string; recent: number; base: number; baseHours: number; wallets: number; moved: Prisma.Decimal | null }[]>`
    SELECT t."runeId",
      count(*) FILTER (WHERE t.time > ${cut})::int AS recent,
      count(*) FILTER (WHERE t.time <= ${cut})::int AS base,
      ${o.baselineHours}::int AS "baseHours",
      (SELECT count(DISTINCT d.owner)::int FROM "AddressDelta" d WHERE d."runeId" = t."runeId" AND d.time > ${cut}) AS wallets,
      sum(t.moved) FILTER (WHERE t.time > ${cut} AND NOT t."isMint") AS moved
    FROM "RuneTx" t WHERE t.time > ${since}
    GROUP BY t."runeId" HAVING count(*) FILTER (WHERE t.time > ${cut}) >= ${o.minTxs}`;
  const tipInfo = await indexTip(db);
  const coveredHours = tipInfo?.time ? (tipInfo.time.getTime() - ((await db.block.findFirst({ orderBy: { height: "asc" } }))?.time.getTime() ?? 0)) / 3600_000 : 0;
  const runes = new Map((await db.rune.findMany({ where: { id: { in: rows.map((r) => r.runeId) } } })).map((r) => [r.id, r]));
  const items = rows
    .map((r) => {
      const rune = runes.get(r.runeId)!;
      const expected = (r.base / Math.max(1, Math.min(o.baselineHours, coveredHours - o.hours))) * o.hours;
      const multiple = expected > 0 ? r.recent / expected : null;
      const newRune = rune.etchedAt > since;
      return { runeId: r.runeId, spacedName: rune.spacedName, symbol: rune.symbol, divisibility: rune.divisibility, recentTxs: r.recent, baselineTxs: r.base, expectedTxs: Math.round(expected * 10) / 10, multiple, wallets: r.wallets, moved: D(r.moved), newRune };
    })
    .filter((r) => r.newRune || (r.multiple !== null && r.multiple >= 3))
    .sort((x, y) => (y.multiple ?? 1e9) - (x.multiple ?? 1e9) || y.recentTxs - x.recentTxs)
    .slice(0, o.limit);
  return { window: { recentFrom: cut.toISOString(), to: a.time.toISOString(), baselineFrom: since.toISOString() }, coveredHours: Math.round(coveredHours), items, method: "Recent tx count vs the baseline hourly rate scaled to the same window; flagged when ≥3× the baseline, or the rune was etched inside the window." };
}

/** Compares current holder distribution with the snapshot closest to `hours` ago. */
export async function distributionChange(ref: string, hours: number, db: DB = prisma) {
  const r = await resolveRune(ref, db);
  const now = await db.holderSnapshot.findFirst({ where: { runeId: r.id }, orderBy: { height: "desc" } });
  const then = await db.holderSnapshot.findFirst({ where: { runeId: r.id, takenAt: { lte: new Date(Date.now() - hours * 3600_000) } }, orderBy: { takenAt: "desc" } });
  const first = await db.holderSnapshot.findFirst({ where: { runeId: r.id }, orderBy: { height: "asc" } });
  const base = then ?? first;
  const balances = (await db.holding.findMany({ where: { runeId: r.id, balance: { gt: 0 } }, select: { balance: true } })).map((h) => B(h.balance));
  const current = concentration(balances);
  if (!base || (now && base.id === now.id && !then))
    return { rune: { id: r.id, spacedName: r.spacedName }, current, previous: null, reason: "Not enough holder snapshots yet to compare over this period." };
  return {
    rune: { id: r.id, spacedName: r.spacedName },
    current,
    previous: { height: base.height, takenAt: base.takenAt.toISOString(), holders: base.holders, top1Share: base.top1Share, top10Share: base.top10Share, gini: base.gini, hhi: base.hhi },
    change: { holders: current.holders - base.holders, top10Share: current.top10Share - base.top10Share, gini: current.gini - base.gini },
  };
}

// ───────────────────────────── flow graph

export interface FlowNode { id: string; kind: "wallet" | "mint" | "burn"; label: string; inflow: string; outflow: string; balance: string | null }
export interface FlowEdge { from: string; to: string; amount: string; txs: string[]; runeId: string }

/**
 * Wallet-to-wallet flow for one rune (or one wallet across runes). Within a
 * transaction, each receiver's amount is attributed to senders pro rata to
 * what they sent — an allocation, since Runes moves balances per output, not
 * per sender. Exchange or identity labels are never inferred.
 */
export async function flowGraph(o: { runeId?: string; address?: string; hours: number; minShare: number; maxEdges: number }, db: DB = prisma) {
  if (!o.runeId && !o.address) throw new BadInput("runeId or address is required");
  const a = await anchor(db);
  const since = new Date(a.time.getTime() - o.hours * 3600_000);
  let txFilter: Prisma.Sql;
  let rune: RuneRow | null = null;
  if (o.runeId) {
    rune = await resolveRune(o.runeId, db);
    txFilter = Prisma.sql`d."runeId" = ${rune.id}`;
  } else {
    const owner = validateAddress(o.address!);
    txFilter = Prisma.sql`(d.txid, d."runeId") IN (SELECT txid, "runeId" FROM "AddressDelta" WHERE owner = ${owner} AND time > ${since})`;
  }
  const ds = await db.$queryRaw<{ txid: string; runeId: string; owner: string; delta: Prisma.Decimal; minted: Prisma.Decimal; premine: Prisma.Decimal; burned: Prisma.Decimal }[]>`
    SELECT d.txid, d."runeId", d.owner, d.delta, t.minted, t.premine, t.burned FROM "AddressDelta" d JOIN "RuneTx" t ON t.txid = d.txid AND t."runeId" = d."runeId"
    WHERE ${txFilter} AND d.time > ${since} LIMIT 50000`;
  const byTx = new Map<string, typeof ds>();
  for (const d of ds) {
    const k = `${d.txid}:${d.runeId}`;
    byTx.set(k, [...(byTx.get(k) ?? []), d]);
  }
  const edges = new Map<string, { from: string; to: string; amount: bigint; txs: Set<string>; runeId: string }>();
  const add = (from: string, to: string, amt: bigint, txid: string, runeId: string) => {
    if (amt <= 0n || from === to) return;
    const k = `${from}\u0000${to}\u0000${runeId}`;
    const e = edges.get(k) ?? { from, to, amount: 0n, txs: new Set(), runeId };
    e.amount += amt;
    e.txs.add(txid);
    edges.set(k, e);
  };
  for (const [, rows] of byTx) {
    const runeId = rows[0]!.runeId, txid = rows[0]!.txid;
    const senders = rows.filter((r) => B(r.delta) < 0n).map((r) => ({ owner: r.owner, amt: -B(r.delta) }));
    const receivers = rows.filter((r) => B(r.delta) > 0n).map((r) => ({ owner: r.owner, amt: B(r.delta) }));
    const created = B(rows[0]!.minted) + B(rows[0]!.premine);
    const sent = senders.reduce((s, x) => s + x.amt, 0n);
    const pool = sent + created;
    for (const rc of receivers) {
      for (const sd of senders) add(sd.owner, rc.owner, (rc.amt * sd.amt) / (pool || 1n), txid, runeId);
      if (created > 0n) add("mint", rc.owner, (rc.amt * created) / (pool || 1n), txid, runeId);
    }
    const burned = B(rows[0]!.burned);
    if (burned > 0n) for (const sd of senders) add(sd.owner, "burn", (burned * sd.amt) / (sent || 1n), txid, runeId);
  }
  const circ = rune ? B(rune.minted) - B(rune.burned) : 0n;
  let list = [...edges.values()];
  if (rune && o.minShare > 0) list = list.filter((e) => ratio(e.amount, circ) >= o.minShare);
  list.sort((x, y) => (y.amount > x.amount ? 1 : -1));
  list = list.slice(0, o.maxEdges);
  const nodes = new Map<string, { inflow: bigint; outflow: bigint }>();
  for (const e of list) {
    const f = nodes.get(e.from) ?? { inflow: 0n, outflow: 0n };
    f.outflow += e.amount;
    nodes.set(e.from, f);
    const t = nodes.get(e.to) ?? { inflow: 0n, outflow: 0n };
    t.inflow += e.amount;
    nodes.set(e.to, t);
  }
  const owners = [...nodes.keys()].filter((k) => k !== "mint" && k !== "burn");
  const bal = rune ? new Map((await db.holding.findMany({ where: { runeId: rune.id, owner: { in: owners } } })).map((h) => [h.owner, D(h.balance)])) : new Map<string, string>();
  return {
    window: { from: since.toISOString(), to: a.time.toISOString() },
    rune: rune ? { id: rune.id, spacedName: rune.spacedName, divisibility: rune.divisibility, symbol: rune.symbol, circulating: circ.toString() } : null,
    method: "Per transaction, each receiver's amount is attributed to senders in proportion to what each sent. Mints/premine appear as the 'mint' source; burns as the 'burn' sink.",
    nodes: [...nodes.entries()].map(([id, f]): FlowNode => ({ id, kind: id === "mint" ? "mint" : id === "burn" ? "burn" : "wallet", label: id === "mint" ? "Minted" : id === "burn" ? "Burned" : id, inflow: f.inflow.toString(), outflow: f.outflow.toString(), balance: bal.get(id) ?? null })),
    edges: list.map((e): FlowEdge => ({ from: e.from, to: e.to, amount: e.amount.toString(), txs: [...e.txs].slice(0, 20), runeId: e.runeId })),
  };
}

export async function compareRunes(a: string, b: string, db: DB = prisma) {
  const [x, y] = await Promise.all([getRune(a, db), getRune(b, db)]);
  const [ax, ay] = await Promise.all([activitySeries({ runeId: x.rune.id, bucket: "day", points: 7 }, db), activitySeries({ runeId: y.rune.id, bucket: "day", points: 7 }, db)]);
  const sum = (s: typeof ax) => s.points.reduce((n, p) => n + p.txs, 0);
  return [x, y].map((r, i) => ({ ...r.rune, concentration: r.concentration, txs7d: sum(i === 0 ? ax : ay) }));
}

export { spike };

export interface RecentBlock {
  height: number;
  hash: string;
  time: string;
  txCount: number;
  runestones: number;
  cenotaphs: number;
  etchings: number;
  mints: number;
  runeTxs: number;
  /** Rune transactions containing a valid mint. */
  mintTxs: number;
  transfers: number;
  topRune: { id: string; spacedName: string; symbol: string | null; txs: number } | null;
}

/** The latest indexed blocks with their rune activity (all counts from the index). */
export async function recentBlocks(limit = 24, db: DB = prisma): Promise<RecentBlock[]> {
  const n = Math.max(1, Math.min(100, Math.floor(limit)));
  const rows = await db.$queryRaw<{ height: number; hash: string; time: Date; txCount: number; runestones: number; cenotaphs: number; etchings: number; mints: number; runeTxs: number; mintTxs: number; transfers: number; topId: string | null; topName: string | null; topSymbol: string | null; topTxs: number | null }[]>`
    WITH b AS (SELECT * FROM "Block" ORDER BY height DESC LIMIT ${n}),
    t AS (
      SELECT x.height, count(DISTINCT x.txid)::int AS "runeTxs",
        count(DISTINCT x.txid) FILTER (WHERE x."isMint")::int AS "mintTxs",
        count(DISTINCT x.txid) FILTER (WHERE NOT x."isMint" AND NOT x."isEtching" AND x.moved > 0)::int AS transfers
      FROM "RuneTx" x JOIN b ON b.height = x.height GROUP BY x.height),
    top AS (
      SELECT DISTINCT ON (x.height) x.height, x."runeId", count(*)::int AS txs
      FROM "RuneTx" x JOIN b ON b.height = x.height
      GROUP BY x.height, x."runeId" ORDER BY x.height, count(*) DESC, x."runeId")
    SELECT b.height, b.hash, b.time, b."txCount", b.runestones, b.cenotaphs, b.etchings, b.mints,
      coalesce(t."runeTxs", 0) AS "runeTxs", coalesce(t."mintTxs", 0) AS "mintTxs", coalesce(t.transfers, 0) AS transfers,
      top."runeId" AS "topId", r."spacedName" AS "topName", r.symbol AS "topSymbol", top.txs AS "topTxs"
    FROM b LEFT JOIN t ON t.height = b.height LEFT JOIN top ON top.height = b.height LEFT JOIN "Rune" r ON r.id = top."runeId"
    ORDER BY b.height DESC`;
  return rows.map((r) => ({
    height: r.height,
    hash: r.hash,
    time: r.time.toISOString(),
    txCount: r.txCount,
    runestones: r.runestones,
    cenotaphs: r.cenotaphs,
    etchings: r.etchings,
    mints: r.mints,
    runeTxs: r.runeTxs,
    mintTxs: r.mintTxs,
    transfers: r.transfers,
    topRune: r.topId ? { id: r.topId, spacedName: r.topName ?? r.topId, symbol: r.topSymbol, txs: r.topTxs ?? 0 } : null,
  }));
}
