import "server-only";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { Kysely, PostgresDialect, SqliteDialect, sql, type Generated, type Transaction } from "kysely";
import pg from "pg";
import type { Kind } from "@/lib/math";

// Token amounts are wei-precision integers stored as decimal strings. *_num columns are
// floating-point copies used only for sorting and aggregates. Timestamps are epoch milliseconds.
export interface TokenRow {
  address: string; market: string; pair: string; distributor: string | null; creator: string; kind: Kind;
  name: string; symbol: string; description: string; image: string | null; website: string | null; metadata_hash: string;
  quote_symbol: string; quote_address: string; usd_ref: number;
  buy_tax_bps: number; sell_tax_bps: number; platform_tax_bps: number; max_shares: number;
  target: string; raised: string; sold: string; progress_bps: number; graduated: number; graduated_at: number | null; liquidity_burned: string | null;
  pool_quote: string; pool_token: string; tax_pending: string; acc_per_share: string; dividends_paid: string; price_num: number; mcap_num: number;
  creator_fees_owed: string; creator_fees_total: string; permit_id: string; tx_hash: string; created_at: number; is_example: number;
}
interface Db {
  tokens: TokenRow;
  trades: {
    id: string; token: string; trader: string; side: "buy" | "sell"; phase: "sale" | "pool"; quote_amount: string; token_amount: string; quote_num: number; token_num: number;
    creator_fee: string; platform_fee: string; price_num: number; tx_hash: string; block: number; created_at: number;
  };
  holders: { token: string; account: string; balance: string; balance_num: number; credit: string; checkpoint: string };
  dividends: { id: string; token: string; kind: "distributed" | "claimed"; account: string | null; amount: string; platform_amount: string; tx_hash: string; created_at: number };
  permits: { id: string; creator: string; digest: string; terms: string; signature: string; expires_at: number; status: "issued" | "used"; token: string; created_at: number };
  metadata: { hash: string; json: string };
  images: { hash: string; mime: string; data: string; created_at: number };
  updates: { id: string; token: string; author: string; body: string; created_at: number };
  watchlist: { account: string; token: string; created_at: number };
  alerts: { id: string; account: string; token: string; type: AlertType; threshold: number; baseline: number; status: "active" | "triggered"; created_at: number };
  notifications: { id: string; account: string; token: string; message: string; is_read: number; created_at: number };
  demo_balances: { account: string; symbol: string; balance: string };
  rate_limits: { key: string; window_start: number; count: Generated<number> };
  kv: { key: string; value: string };
}
export type AlertType = "progress" | "graduation" | "price_up" | "price_down";
export type DB = Kysely<Db>;
export type Trx = Transaction<Db> | DB;

const TABLES = [
  `CREATE TABLE IF NOT EXISTS tokens (address TEXT PRIMARY KEY, market TEXT NOT NULL, pair TEXT NOT NULL, distributor TEXT, creator TEXT NOT NULL, kind TEXT NOT NULL,
    name TEXT NOT NULL, symbol TEXT NOT NULL, description TEXT NOT NULL, image TEXT, website TEXT, metadata_hash TEXT NOT NULL,
    quote_symbol TEXT NOT NULL, quote_address TEXT NOT NULL, usd_ref DOUBLE PRECISION NOT NULL,
    buy_tax_bps INTEGER NOT NULL, sell_tax_bps INTEGER NOT NULL, platform_tax_bps INTEGER NOT NULL, max_shares INTEGER NOT NULL,
    target TEXT NOT NULL, raised TEXT NOT NULL, sold TEXT NOT NULL, progress_bps INTEGER NOT NULL, graduated INTEGER NOT NULL, graduated_at DOUBLE PRECISION, liquidity_burned TEXT,
    pool_quote TEXT NOT NULL, pool_token TEXT NOT NULL, tax_pending TEXT NOT NULL, acc_per_share TEXT NOT NULL, dividends_paid TEXT NOT NULL,
    price_num DOUBLE PRECISION NOT NULL, mcap_num DOUBLE PRECISION NOT NULL, creator_fees_owed TEXT NOT NULL, creator_fees_total TEXT NOT NULL,
    permit_id TEXT NOT NULL, tx_hash TEXT NOT NULL, created_at DOUBLE PRECISION NOT NULL, is_example INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS tokens_creator ON tokens (creator)`,
  `CREATE TABLE IF NOT EXISTS trades (id TEXT PRIMARY KEY, token TEXT NOT NULL, trader TEXT NOT NULL, side TEXT NOT NULL, phase TEXT NOT NULL, quote_amount TEXT NOT NULL, token_amount TEXT NOT NULL,
    quote_num DOUBLE PRECISION NOT NULL, token_num DOUBLE PRECISION NOT NULL, creator_fee TEXT NOT NULL, platform_fee TEXT NOT NULL, price_num DOUBLE PRECISION NOT NULL, tx_hash TEXT NOT NULL, block DOUBLE PRECISION NOT NULL, created_at DOUBLE PRECISION NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS trades_token_time ON trades (token, created_at)`,
  `CREATE INDEX IF NOT EXISTS trades_time ON trades (created_at)`,
  `CREATE TABLE IF NOT EXISTS holders (token TEXT NOT NULL, account TEXT NOT NULL, balance TEXT NOT NULL, balance_num DOUBLE PRECISION NOT NULL, credit TEXT NOT NULL, checkpoint TEXT NOT NULL, PRIMARY KEY (token, account))`,
  `CREATE INDEX IF NOT EXISTS holders_account ON holders (account)`,
  `CREATE TABLE IF NOT EXISTS dividends (id TEXT PRIMARY KEY, token TEXT NOT NULL, kind TEXT NOT NULL, account TEXT, amount TEXT NOT NULL, platform_amount TEXT NOT NULL, tx_hash TEXT NOT NULL, created_at DOUBLE PRECISION NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS dividends_token ON dividends (token, created_at)`,
  `CREATE TABLE IF NOT EXISTS permits (id TEXT PRIMARY KEY, creator TEXT NOT NULL, digest TEXT NOT NULL, terms TEXT NOT NULL, signature TEXT NOT NULL, expires_at DOUBLE PRECISION NOT NULL, status TEXT NOT NULL, token TEXT NOT NULL, created_at DOUBLE PRECISION NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS metadata (hash TEXT PRIMARY KEY, json TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS images (hash TEXT PRIMARY KEY, mime TEXT NOT NULL, data TEXT NOT NULL, created_at DOUBLE PRECISION NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS updates (id TEXT PRIMARY KEY, token TEXT NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, created_at DOUBLE PRECISION NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS updates_token ON updates (token, created_at)`,
  `CREATE TABLE IF NOT EXISTS watchlist (account TEXT NOT NULL, token TEXT NOT NULL, created_at DOUBLE PRECISION NOT NULL, PRIMARY KEY (account, token))`,
  `CREATE TABLE IF NOT EXISTS alerts (id TEXT PRIMARY KEY, account TEXT NOT NULL, token TEXT NOT NULL, type TEXT NOT NULL, threshold DOUBLE PRECISION NOT NULL, baseline DOUBLE PRECISION NOT NULL, status TEXT NOT NULL, created_at DOUBLE PRECISION NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS alerts_token ON alerts (token, status)`,
  `CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, account TEXT NOT NULL, token TEXT NOT NULL, message TEXT NOT NULL, is_read INTEGER NOT NULL, created_at DOUBLE PRECISION NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS notifications_account ON notifications (account, created_at)`,
  `CREATE TABLE IF NOT EXISTS demo_balances (account TEXT NOT NULL, symbol TEXT NOT NULL, balance TEXT NOT NULL, PRIMARY KEY (account, symbol))`,
  `CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, window_start DOUBLE PRECISION NOT NULL, count INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
];

/** Adapts Node's built-in SQLite to the driver shape Kysely expects, so no native package is needed. */
function openSqlite(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
  const raw = new DatabaseSync(path);
  raw.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  return {
    close: () => raw.close(),
    prepare(text: string) {
      const stmt = raw.prepare(text);
      return {
        reader: /^\s*(select|with|pragma)/i.test(text) || /\breturning\b/i.test(text),
        all: (p: readonly unknown[]) => stmt.all(...(p as never[])),
        run: (p: readonly unknown[]) => stmt.run(...(p as never[])) as { changes: number | bigint; lastInsertRowid: number | bigint },
        iterate: (p: readonly unknown[]) => stmt.iterate(...(p as never[])),
      };
    },
  };
}

export const isPostgres = () => /^postgres(ql)?:/.test(process.env.DATABASE_URL || "");

async function open(): Promise<DB> {
  const url = process.env.DATABASE_URL || "file:./.data/launchpad.db";
  const db: DB = isPostgres()
    ? new Kysely<Db>({ dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: url, max: 5 }) }) })
    : new Kysely<Db>({ dialect: new SqliteDialect({ database: openSqlite(url.replace(/^file:/, "")) as never }) });
  if (isPostgres()) {
    // Serialise first-boot DDL across instances.
    await db.connection().execute(async (c) => {
      await sql`SELECT pg_advisory_lock(746101)`.execute(c);
      try { for (const t of TABLES) await sql.raw(t).execute(c); } finally { await sql`SELECT pg_advisory_unlock(746101)`.execute(c); }
    });
  } else for (const t of TABLES) await sql.raw(t).execute(db);
  return db;
}

const g = globalThis as unknown as { __launchpadDb?: Promise<DB> };
export function getDb(): Promise<DB> {
  g.__launchpadDb ??= open().catch((e) => { g.__launchpadDb = undefined; throw e; });
  return g.__launchpadDb;
}
export async function closeDb() { const p = g.__launchpadDb; g.__launchpadDb = undefined; await (await p)?.destroy(); }

export async function getToken(trx: Trx, address: string, lock = false): Promise<TokenRow | undefined> {
  let q = trx.selectFrom("tokens").selectAll().where("address", "=", address.toLowerCase());
  // SQLite serialises writers already; Postgres needs the row lock.
  if (lock && isPostgres()) q = q.forUpdate();
  return q.executeTakeFirst();
}

export async function kvGet(trx: Trx, key: string) { return (await trx.selectFrom("kv").select("value").where("key", "=", key).executeTakeFirst())?.value; }
export async function kvSet(trx: Trx, key: string, value: string) {
  await trx.insertInto("kv").values({ key, value }).onConflict((c) => c.column("key").doUpdateSet({ value })).execute();
}
/** Returns the stored value, creating it once if absent. Safe under concurrent callers. */
export async function kvOnce(trx: Trx, key: string, make: () => string) {
  const have = await kvGet(trx, key);
  if (have) return have;
  await trx.insertInto("kv").values({ key, value: make() }).onConflict((c) => c.column("key").doNothing()).execute();
  return (await kvGet(trx, key))!;
}
