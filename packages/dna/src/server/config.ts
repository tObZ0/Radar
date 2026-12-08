import { z } from "zod";

const bool = (d: boolean) => z.enum(["true", "false", "1", "0"]).optional().transform((v) => (v === undefined ? d : v === "true" || v === "1"));

const schema = z.object({
  /** auto: Alchemy when ALCHEMY_API_KEY is set and the network is supported, else explorers. */
  DNA_HISTORY_PROVIDER: z.enum(["auto", "alchemy", "explorer"]).default("auto"),
  ALCHEMY_API_KEY: z.string().optional(),
  ETHERSCAN_API_KEY: z.string().optional(),
  /** none disables USD pricing entirely (metrics depending on prices become unavailable). */
  DNA_PRICE_PROVIDER: z.enum(["defillama", "none"]).default("defillama"),
  DEFILLAMA_COINS_URL: z.string().url().default("https://coins.llama.fi"),
  DNA_DEMO_ENABLED: bool(true),
  /** inline: run analyses in the web process. queue: enqueue to BullMQ for the DNA worker. */
  DNA_JOB_MODE: z.enum(["inline", "queue"]).default("inline"),
  REDIS_URL: z.string().optional(),
  /** Reuse raw history younger than this. */
  DNA_RAW_TTL_MIN: z.coerce.number().int().min(0).default(15),
  /** A profile younger than this is served without re-analysis unless forced. */
  DNA_PROFILE_TTL_MIN: z.coerce.number().int().min(0).default(30),
  DNA_MAX_PAGES_FREE: z.coerce.number().int().min(1).max(100).default(3),
  DNA_MAX_PAGES_PRO: z.coerce.number().int().min(1).max(200).default(20),
  DNA_NEIGHBORS: z.coerce.number().int().min(0).max(20).default(6),
  DNA_FREE_DAILY_INVESTIGATIONS: z.coerce.number().int().min(0).default(10),
  /** Plan assigned to new workspaces. Keep FREE in production; PRO is convenient for self-hosting. */
  DNA_DEFAULT_PLAN: z.enum(["FREE", "PRO"]).default("FREE"),
  ANTHROPIC_API_KEY: z.string().optional(),
  DNA_AI_ENABLED: bool(true),
  DNA_AI_MODEL: z.string().default("claude-opus-5-5"),
  DNA_WATCH_INTERVAL_MIN: z.coerce.number().int().min(5).default(30),
  /** Public origin of the app, used for links in delivered alerts and the same-origin write check. */
  DNA_APP_URL: z.string().url().optional(),
  /** Server-wide Telegram bot used for TELEGRAM channels. Without it, Telegram delivery is off. */
  DNA_TELEGRAM_BOT_TOKEN: z.string().regex(/^\d+:[A-Za-z0-9_-]{20,}$/, "expected <id>:<secret>").optional(),
  /** Resend (https://resend.com) credentials for EMAIL channels. Without both, email delivery is off. */
  RESEND_API_KEY: z.string().optional(),
  DNA_EMAIL_FROM: z.string().min(3).optional(),
  /** Attempts per delivery before it is marked FAILED (exponential backoff between attempts). */
  DNA_DELIVERY_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(6),
  /** Test-only: allow webhook targets on loopback addresses. Rejected when NODE_ENV=production. */
  DNA_WEBHOOK_ALLOW_LOOPBACK: bool(false),
});

export type DnaConfig = z.infer<typeof schema>;
let cached: DnaConfig | undefined;

export function dnaConfig(env: Record<string, string | undefined> = process.env): DnaConfig {
  if (cached && env === process.env) return cached;
  const r = schema.safeParse(Object.fromEntries(Object.entries(env).filter(([, v]) => v !== "")));
  if (r.success && r.data.DNA_WEBHOOK_ALLOW_LOOPBACK && env.NODE_ENV === "production") throw new Error("Invalid Wallet DNA configuration: DNA_WEBHOOK_ALLOW_LOOPBACK must not be set in production");
  if (!r.success) throw new Error("Invalid Wallet DNA configuration: " + r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  if (env === process.env) cached = r.data;
  return r.data;
}

export const resetConfigCache = () => {
  cached = undefined;
};
