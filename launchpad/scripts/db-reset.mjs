// Deletes the local SQLite database. Postgres databases are left alone.
import { existsSync, rmSync } from "node:fs";
for (const f of [".env.local", ".env"]) if (existsSync(f)) process.loadEnvFile(f);
const url = process.env.DATABASE_URL || "file:./.data/launchpad.db";
if (!url.startsWith("file:")) { console.error("DATABASE_URL is not a local SQLite file. Nothing was deleted."); process.exit(1); }
const path = url.slice(5);
for (const x of ["", "-wal", "-shm"]) rmSync(path + x, { force: true });
console.log(`Deleted ${path}. It is created again when the app starts.`);
