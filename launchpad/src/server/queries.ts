import "server-only";
import { sql } from "kysely";
import { getAddress, type Address } from "viem";
import { SUPPLY } from "@/lib/math";
import type { DividendEntry, SafetyItem, TokenDetail, TokenSummary, Trade } from "@/lib/types";
import { getConfig, isDemo } from "./config";
import { demoBalance } from "./demo";
import { getDb, getToken, type TokenRow } from "./db";
import { pendingDividends } from "./ledger";
import { chainFacts, chainClaimable } from "./chain";

export const FILTERS = ["all", "taxfree", "taxed", "fair", "soon", "graduated", "okb", "xstocks"] as const;
export const SORTS = ["newest", "mcap", "volume", "progress"] as const;
/** "Graduating soon" means at least this much of the sale is done. */
export const SOON_BPS = 7_000;

const DAY = 86_400_000;
type Row = TokenRow & { volume: number | null; holder_count: number | string | null };
const summary = (t: Row): TokenSummary => ({
  address: getAddress(t.address), name: t.name, symbol: t.symbol, image: t.image, kind: t.kind, creator: getAddress(t.creator), quote: t.quote_symbol, price: t.price_num, marketCap: t.mcap_num,
  volume24h: Number(t.volume ?? 0), progressBps: t.progress_bps, graduated: !!t.graduated, graduatedAt: t.graduated_at, buyTaxBps: t.buy_tax_bps, sellTaxBps: t.sell_tax_bps,
  createdAt: t.created_at, holders: Number(t.holder_count ?? 0), isExample: !!t.is_example,
});

async function base() {
  const db = await getDb();
  const since = Date.now() - DAY;
  return db.selectFrom("tokens")
    .leftJoin((eb) => eb.selectFrom("trades").select(["token", (e) => e.fn.sum<number>("quote_num").as("volume")]).where("created_at", ">=", since).groupBy("token").as("v"), (j) => j.onRef("v.token", "=", "tokens.address"))
    .leftJoin((eb) => eb.selectFrom("holders").select(["token", (e) => e.fn.countAll<number>().as("holder_count")]).where("balance", "!=", "0").groupBy("token").as("h"), (j) => j.onRef("h.token", "=", "tokens.address"))
    .selectAll("tokens").select(["v.volume", "h.holder_count"]);
}

export interface ListOptions { q?: string; filter?: (typeof FILTERS)[number]; sort?: (typeof SORTS)[number]; limit?: number; offset?: number; creator?: string; addresses?: string[] }
export async function listTokens(o: ListOptions = {}): Promise<{ items: TokenSummary[]; more: boolean }> {
  let q = await base();
  const term = o.q?.trim().toLowerCase();
  if (term) {
    // Treat % and _ as literal text.
    const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const has = (col: string) => sql<boolean>`lower(${sql.ref(col)}) like ${like} escape '\\'`;
    q = q.where((eb) => eb.or(/^0x[0-9a-f]{4,}$/.test(term) ? [has("tokens.address")] : [has("tokens.name"), has("tokens.symbol"), has("tokens.address")]));
  }
  if (o.filter === "taxfree" || o.filter === "taxed" || o.filter === "fair") q = q.where("tokens.kind", "=", o.filter);
  if (o.filter === "soon") q = q.where("tokens.graduated", "=", 0).where("tokens.progress_bps", ">=", SOON_BPS);
  if (o.filter === "graduated") q = q.where("tokens.graduated", "=", 1);
  if (o.filter === "okb") q = q.where("tokens.quote_symbol", "=", "OKB");
  if (o.filter === "xstocks") q = q.where("tokens.quote_symbol", "!=", "OKB");
  if (o.creator) q = q.where("tokens.creator", "=", o.creator.toLowerCase());
  if (o.addresses) q = q.where("tokens.address", "in", o.addresses.length ? o.addresses : [""]);
  // Amounts in different pricing tokens are compared through the configured reference rate.
  if (o.sort === "mcap") q = q.orderBy(sql`tokens.mcap_num * tokens.usd_ref`, "desc");
  else if (o.sort === "volume") q = q.orderBy(sql`coalesce(v.volume, 0) * tokens.usd_ref`, "desc");
  else if (o.sort === "progress") q = q.orderBy("tokens.progress_bps", "desc");
  const limit = o.limit ?? 24;
  const rows = (await q.orderBy("tokens.created_at", "desc").orderBy("tokens.address").limit(limit + 1).offset(o.offset ?? 0).execute()) as Row[];
  return { items: rows.slice(0, limit).map(summary), more: rows.length > limit };
}

const share = (balance: string | bigint) => Number((BigInt(balance) * 1_000_000n) / SUPPLY) / 10_000;

export async function tokenDetail(address: string): Promise<TokenDetail | null> {
  const db = await getDb();
  const t = (await (await base()).where("tokens.address", "=", address.toLowerCase()).executeTakeFirst()) as Row | undefined;
  if (!t) return null;
  const [trades, top, points, updates, dividends, creatorHolding] = await Promise.all([
    db.selectFrom("trades").selectAll().where("token", "=", t.address).orderBy("created_at", "desc").orderBy("id").limit(40).execute(),
    db.selectFrom("holders").select(["account", "balance"]).where("token", "=", t.address).where("balance", "!=", "0").orderBy("balance_num", "desc").limit(15).execute(),
    db.selectFrom("trades").select(["created_at", "price_num"]).where("token", "=", t.address).orderBy("created_at", "desc").limit(1000).execute(),
    db.selectFrom("updates").select(["id", "body", "created_at"]).where("token", "=", t.address).orderBy("created_at", "desc").limit(20).execute(),
    dividendHistory({ token: t.address, limit: 20 }),
    db.selectFrom("holders").select("balance").where("token", "=", t.address).where("account", "=", t.creator).executeTakeFirst(),
  ]);
  const series = points.reverse().map((p) => ({ t: p.created_at, p: p.price_num }));
  return {
    ...summary(t), description: t.description, website: t.website,
    state: {
      market: getAddress(t.market), pair: getAddress(t.pair), distributor: t.distributor ? getAddress(t.distributor) : null, target: t.target, raised: t.raised, sold: t.sold, poolQuote: t.pool_quote, poolToken: t.pool_token,
      maxShares: t.max_shares, dividendsPaid: t.dividends_paid, creatorFeesOwed: t.creator_fees_owed, creatorFeesTotal: t.creator_fees_total, liquidityBurned: t.liquidity_burned,
    },
    permit: { id: t.permit_id, txHash: t.tx_hash },
    trades: trades.map((x): Trade => ({ id: x.id, trader: getAddress(x.trader), side: x.side, phase: x.phase, quoteAmount: x.quote_amount, tokenAmount: x.token_amount, price: x.price_num, txHash: x.tx_hash, at: x.created_at })),
    topHolders: top.map((h) => ({ account: getAddress(h.account), balance: h.balance, share: share(h.balance), isCreator: h.account === t.creator })),
    series, updates: updates.map((u) => ({ id: u.id, body: u.body, at: u.created_at })), dividendHistory: dividends,
    safety: await safety(t, share(creatorHolding?.balance ?? "0")),
  };
}

/** Creator holdings at or above this share of supply are flagged. */
const CREATOR_FLAG_PCT = 5;
async function safety(t: TokenRow, creatorPct: number): Promise<SafetyItem[]> {
  const demo = isDemo();
  const facts = demo ? null : await chainFacts(t);
  const burned = demo ? (t.graduated ? 100 : null) : (facts?.burnedPct ?? null);
  const permitOk = demo || facts?.permitUsed;
  return [
    {
      id: "permit", label: permitOk ? "Permit verified" : "Permit not confirmed", status: permitOk ? "confirmed" : "attention",
      detail: demo ? "The app checked this launch's ML-DSA-65 signature. Demo launches are not on-chain." : permitOk ? "The permit contract verified an ML-DSA-65 signature for these exact terms and marked it used." : "The permit contract could not be read just now.",
    },
    t.graduated
      ? { id: "liquidity", label: burned !== null && burned > 99.99 ? "Liquidity burned" : "Liquidity burn not confirmed", status: burned !== null && burned > 99.99 ? "confirmed" : "attention",
          detail: demo ? "Pool tokens are marked burned in the demo ledger." : burned === null ? "The pool could not be read just now." : `${burned.toFixed(2)}% of pool tokens are held by addresses nobody controls.` }
      : { id: "liquidity", label: "Liquidity not created yet", status: "pending", detail: "The pool is created and its liquidity burned when the sale sells out. Until then you can only sell back to this sale." },
    t.kind === "taxed"
      ? { id: "tax", label: `Tax: ${t.buy_tax_bps / 100}% buy, ${t.sell_tax_bps / 100}% sell`, status: "note", detail: `Applies to pool trades after graduation and cannot be changed. ${100 - t.platform_tax_bps / 100}% of it goes to holders.` }
      : { id: "tax", label: "No token tax", status: "confirmed", detail: "This token's contract charges nothing on pool trades. The pool keeps its own 0.3% fee." },
    t.max_shares
      ? { id: "limit", label: `Wallet limit: ${t.max_shares} shares`, status: "note", detail: `At most ${(t.max_shares / 10).toFixed(1)}% of the sale per wallet. One person can still use several wallets, and the limit ends at graduation.` }
      : { id: "limit", label: "No wallet limit", status: "note", detail: "A single wallet can buy any amount." },
    creatorPct >= CREATOR_FLAG_PCT
      ? { id: "creator", label: `Creator holds ${creatorPct.toFixed(2)}% of supply`, status: "attention", detail: "A large holder selling can move the price sharply." }
      : { id: "creator", label: `Creator holds ${creatorPct.toFixed(2)}% of supply`, status: "note", detail: `Below the ${CREATOR_FLAG_PCT}% level we flag. The creator may hold more in other wallets.` },
  ];
}

export async function dividendHistory(o: { token?: string; account?: string; limit?: number }): Promise<DividendEntry[]> {
  const db = await getDb();
  let q = db.selectFrom("dividends").selectAll();
  if (o.token) q = q.where("token", "=", o.token);
  if (o.account) q = q.where("account", "=", o.account.toLowerCase());
  const rows = await q.orderBy("created_at", "desc").limit(o.limit ?? 50).execute();
  return rows.map((d) => ({ id: d.id, kind: d.kind, account: d.account ? getAddress(d.account) : null, amount: d.amount, txHash: d.tx_hash, at: d.created_at }));
}

export async function accountBalances(account: string) {
  if (!isDemo()) return null;
  const db = await getDb();
  return Object.fromEntries(await Promise.all(getConfig().quotes.map(async (q) => [q.symbol, (await demoBalance(db, account, q.symbol)).toString()] as const)));
}

export async function portfolio(account: string) {
  const db = await getDb();
  const held = await db.selectFrom("holders").select(["token", "balance"]).where("account", "=", account.toLowerCase()).where("balance", "!=", "0").execute();
  const [tokens, created, balances] = await Promise.all([
    listTokens({ addresses: held.map((h) => h.token), limit: 200 }), listTokens({ creator: account, limit: 100 }), accountBalances(account),
  ]);
  const by = new Map(held.map((h) => [h.token, h.balance]));
  const holdings = tokens.items.map((t) => { const balance = by.get(t.address.toLowerCase())!; return { token: t, balance, value: (Number(BigInt(balance) / 10n ** 12n) / 1e6) * t.price }; });
  return { holdings, created: created.items, balances };
}

export async function rewards(account: string) {
  const db = await getDb();
  const who = account.toLowerCase();
  const rows = await db.selectFrom("holders").innerJoin("tokens", "tokens.address", "holders.token").selectAll("tokens")
    .select(["holders.balance as h_balance", "holders.credit as h_credit", "holders.checkpoint as h_checkpoint"]).where("holders.account", "=", who).where("tokens.kind", "=", "taxed").execute();
  const claims = await db.selectFrom("dividends").selectAll().where("account", "=", who).orderBy("created_at", "desc").limit(100).execute();
  const items = await Promise.all(rows.map(async (t) => ({
    token: getAddress(t.address), name: t.name, symbol: t.symbol, image: t.image, quote: t.quote_symbol, distributor: t.distributor ? getAddress(t.distributor) : null, graduated: !!t.graduated,
    balance: t.h_balance, totalPaid: t.dividends_paid,
    claimable: (isDemo() ? pendingDividends(t, { balance: t.h_balance, credit: t.h_credit, checkpoint: t.h_checkpoint }) : await chainClaimable(t, account as Address)).toString(),
    claimed: claims.filter((c) => c.token === t.address).reduce((a, c) => a + BigInt(c.amount), 0n).toString(),
  })));
  const info = new Map(rows.map((r) => [r.address, r]));
  return {
    items: items.filter((i) => i.balance !== "0" || i.claimable !== "0" || i.claimed !== "0"),
    history: claims.map((c) => ({ id: c.id, token: getAddress(c.token), symbol: info.get(c.token)?.symbol ?? "", quote: info.get(c.token)?.quote_symbol ?? "", amount: c.amount, txHash: c.tx_hash, at: c.created_at })),
  };
}

export async function creatorDashboard(account: string) {
  const db = await getDb();
  const { items } = await listTokens({ creator: account, limit: 100 });
  if (!items.length) return { launches: [] };
  const rows = await db.selectFrom("tokens").select(["address", "market", "creator_fees_owed", "creator_fees_total"]).where("creator", "=", account.toLowerCase()).execute();
  const vols = await db.selectFrom("trades").select(["token", (e) => e.fn.sum<number>("quote_num").as("v")]).where("token", "in", rows.map((r) => r.address)).groupBy("token").execute();
  return {
    launches: items.map((t) => {
      const r = rows.find((x) => x.address === t.address.toLowerCase())!;
      return { ...t, market: getAddress(r.market), feesOwed: r.creator_fees_owed, feesTotal: r.creator_fees_total, volumeAll: Number(vols.find((v) => v.token === r.address)?.v ?? 0) };
    }),
  };
}

export async function leaderboards() {
  const db = await getDb();
  const [volume, progress, creators] = await Promise.all([
    listTokens({ sort: "volume", limit: 10 }),
    (async () => { const rows = (await (await base()).where("tokens.graduated", "=", 0).orderBy("tokens.progress_bps", "desc").orderBy("tokens.created_at").limit(10).execute()) as Row[]; return rows.map(summary); })(),
    db.selectFrom("tokens").select(["creator", (e) => e.fn.sum<number>("graduated").as("graduated"), (e) => e.fn.countAll<number>().as("launches")]).groupBy("creator").orderBy("graduated", "desc").orderBy("launches", "desc").orderBy("creator").limit(10).execute(),
  ]);
  return { volume: volume.items.filter((t) => t.volume24h > 0), progress, creators: creators.map((c) => ({ creator: getAddress(c.creator), graduated: Number(c.graduated), launches: Number(c.launches) })).filter((c) => c.graduated > 0) };
}
export async function mustToken(address: string) { const t = await getToken(await getDb(), address); if (!t) { const { UserError } = await import("./http"); throw new UserError("Token not found.", 404); } return t; }
