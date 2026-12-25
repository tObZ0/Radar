import { mkdirSync } from "node:fs";
import path from "node:path";
import { MIGRATIONS } from "./migrations";
import { seed } from "./seed";

/**
 * One small interface over SQLite (local file or Turso) and Postgres.
 * Queries use "?" placeholders and SQL that both engines understand.
 */
export type Param = string | number | null;
export interface Db {
  dialect: "sqlite" | "postgres";
  query<T = Record<string, unknown>>(sql: string, params?: Param[]): Promise<T[]>;
}

export const DEFAULT_URL = "file:./data/sprylo.db";

export function numberPlaceholders(sql: string) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

async function openPostgres(url: string): Promise<Db> {
  const { Pool, types } = await import("pg");
  types.setTypeParser(20, Number); // BIGINT: we only store counts and millisecond timestamps
  const pool = new Pool({ connectionString: url, max: Number(process.env.DATABASE_POOL_MAX) || 5 });
  pool.on("error", (e) => console.error("[db] idle client error", e.message));

  const client = await pool.connect();
  try {
    // The lock stops several cold starts from migrating at once.
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(772631)");
    const run = async <T,>(sql: string, params: Param[] = []) =>
      (await client.query(numberPlaceholders(sql), params)).rows as T[];
    await migrate({ dialect: "postgres", query: run });
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  return {
    dialect: "postgres",
    query: async <T,>(sql: string, params: Param[] = []) =>
      (await pool.query(numberPlaceholders(sql), params)).rows as T[],
  };
}

async function openSqlite(url: string): Promise<Db> {
  const { createClient } = await import("@libsql/client");
  if (url.startsWith("file:")) mkdirSync(path.dirname(path.resolve(url.slice(5))), { recursive: true });
  const client = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });
  if (url.startsWith("file:")) {
    await client.execute("PRAGMA busy_timeout = 5000");
    await client.execute("PRAGMA journal_mode = WAL");
  }
  const db: Db = {
    dialect: "sqlite",
    query: async <T,>(sql: string, params: Param[] = []) => {
      const result = await client.execute({ sql, args: params });
      return result.rows.map((row) => Object.fromEntries(result.columns.map((c, i) => [c, row[i]]))) as T[];
    },
  };
  await migrate(db);
  return db;
}

async function migrate(db: Db) {
  await db.query("CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, applied_at BIGINT NOT NULL)");
  const done = new Set((await db.query<{ id: number }>("SELECT id FROM schema_migrations")).map((r) => Number(r.id)));
  for (const [i, statements] of MIGRATIONS.entries()) {
    if (done.has(i + 1)) continue;
    for (const sql of statements) await db.query(sql);
    await db.query("INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?) ON CONFLICT (id) DO NOTHING", [i + 1, Date.now()]);
  }
  if (process.env.SEED_EXAMPLES !== "false") await seed(db);
}

export async function openDb(url = process.env.DATABASE_URL || DEFAULT_URL): Promise<Db> {
  if (!process.env.DATABASE_URL && process.env.VERCEL) {
    throw new Error("DATABASE_URL is not set. Serverless hosts have no lasting disk, so set a Postgres URL.");
  }
  return /^postgres(ql)?:\/\//.test(url) ? openPostgres(url) : openSqlite(url);
}

// Kept on globalThis so dev-server reloads reuse one connection.
const store = globalThis as unknown as { __spryloDb?: Promise<Db> };
export function db(): Promise<Db> {
  store.__spryloDb ??= openDb().catch((e) => {
    store.__spryloDb = undefined;
    throw e;
  });
  return store.__spryloDb;
}
