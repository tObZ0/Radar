import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  REDIS_URL: z.string().optional(),
  BITCOIN_NETWORK: z.enum(["mainnet", "testnet", "signet", "regtest"]).default("mainnet"),
  INDEX_MODE: z.enum(["full", "window"]).default("window"),
  INDEX_START_HEIGHT: z.coerce.number().int().positive().optional(),
  INDEX_WINDOW_BLOCKS: z.coerce.number().int().min(1).default(144),
  INDEX_INTERVAL_MS: z.coerce.number().int().min(1000).default(15_000),
  MAX_BLOCKS_PER_TICK: z.coerce.number().int().min(1).default(25),
  MARKET_INTERVAL_MS: z.coerce.number().int().min(10_000).default(300_000),
  MARKET_TOP_RUNES: z.coerce.number().int().min(0).max(500).default(30),
  SNAPSHOT_EVERY_BLOCKS: z.coerce.number().int().min(1).default(6),
  ALERT_INTERVAL_MS: z.coerce.number().int().min(1000).default(20_000),
  ORD_URL: z.string().url().optional(),
  WORKER_PORT: z.coerce.number().int().default(8787),
  LOG_LEVEL: z.string().default("info"),
});

export type WorkerConfig = z.infer<typeof schema>;

export function loadConfig(env = process.env): WorkerConfig {
  const r = schema.safeParse(env);
  if (!r.success) throw new Error("Invalid worker environment: " + r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return r.data;
}
