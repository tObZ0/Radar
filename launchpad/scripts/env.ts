// Loads .env.local then .env, the same files Next.js reads. Existing variables win.
import { existsSync } from "node:fs";
for (const f of [".env.local", ".env"]) if (existsSync(f)) process.loadEnvFile(f);
