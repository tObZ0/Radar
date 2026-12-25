/** Creates the tables and example tokens. The app also does this on its first request. */
import { existsSync } from "node:fs";
import { DEFAULT_URL, openDb } from "../lib/server/db";

for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);

openDb().then(async (db) => {
  const [{ n }] = await db.query<{ n: number }>("SELECT COUNT(*) AS n FROM tokens");
  const where = db.dialect === "postgres" ? "Postgres" : process.env.DATABASE_URL || DEFAULT_URL;
  console.log(`Database ready (${where}). ${n} tokens.`);
  process.exit(0);
}, (e) => {
  console.error(`Database setup failed: ${e.message}`);
  process.exit(1);
});
