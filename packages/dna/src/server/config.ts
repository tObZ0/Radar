import { z } from "zod";

const bool = (d: boolean) => z.enum(["true", "false", "1", "0"]).optional().transform((v) => (v === undefined ? d : v === "true" || v === "1"));

const schema = z.object({
  /** auto: first configured provider supporting the network, in order alchemy, goldrush, moralis, explorer. */
  DNA_HISTORY_PROVIDER: z.enum(["auto", "alchemy", "explorer", "goldrush", "moralis"]).default("auto"),
  ALCHEMY_API_KEY: z.string().optional(),
  /** GoldRush (Covalent) key for transactions_v3 history. */
  GOLDRUSH_API_KEY: z.string().optional(),
  /** Moralis key for the wallet history endpoint. */
  MORALIS_API_KEY: z.string().optional(),
  ETHERSCAN_API_KEY: z.string().optional(),
  /** none disables USD pricing entirely (metrics depending on prices become unavailable). */
  DNA_PRICE_PROVIDER: z.enum(["defillama", "none"]).default("defillama"),
  DEFILLAMA_COINS_URL: z.string().url().default("https://coins.llama.fi"),
  /** Post-entry DEX volume change. geckoterminal: public API, no key. none: reported unavailable. */
  DNA_VOLUME_PROVIDER: z.enum(["geckoterminal", "none"]).default("geckoterminal"),
  GECKOTERMINAL_API_URL: z.string().url().default("https://api.geckoterminal.com/api/v2"),
  /** Tokens looked up per analysis (2 requests each at ~28 requests/minute). */
  DNA_VOLUME_MAX_TOKENS: z.coerce.number().int().min(0).max(100).default(15),
  /** Per-transaction lookups per analysis to find sells whose proceeds went to another address (2 requests each). */
  DNA_PAYOUT_LOOKUPS: z.coerce.number().int().min(0).max(500).default(60),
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
  /** Bearer secret for /api/cron/tick (serverless replacement for the DNA worker's loops). Unset = the route is disabled. */
  CRON_SECRET: z.string().min(16, "use at least 16 characters").optional(),
  DNA_WATCH_INTERVAL_MIN: z.coerce.number().int().min(5).default(30),
  /** Public origin of the app; used for the same-origin write check, billing return URLs and links in delivered alerts and sign-in emails (never built from the request Host header). */
  DNA_APP_URL: z.string().url().optional(),
  /** Stripe billing is enabled only when all three are set together with DNA_APP_URL. */
  STRIPE_SECRET_KEY: z.string().regex(/^(sk|rk)_(test|live)_\w+$/, "must be a Stripe secret or restricted key (sk_… / rk_…)").optional(),
  STRIPE_WEBHOOK_SECRET: z.string().regex(/^whsec_\w+$/, "must be a webhook signing secret (whsec_…)").optional(),
  STRIPE_PRICE_PRO: z.string().regex(/^price_\w+$/, "must be a Stripe price id (price_…)").optional(),
  /** Server-wide Telegram bot used for TELEGRAM channels. Without it, Telegram delivery is off. */
  DNA_TELEGRAM_BOT_TOKEN: z.string().regex(/^\d+:[A-Za-z0-9_-]{20,}$/, "expected <id>:<secret>").optional(),
  /** Resend (https://resend.com) credentials for EMAIL channels. Without both, email delivery is off. */
  RESEND_API_KEY: z.string().optional(),
  DNA_EMAIL_FROM: z.string().min(3).optional(),
  /** Attempts per delivery before it is marked FAILED (exponential backoff between attempts). */
  DNA_DELIVERY_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(6),
  /** Test-only: allow webhook targets on loopback addresses. Rejected when NODE_ENV=production. */
  DNA_WEBHOOK_ALLOW_LOOPBACK: bool(false),
  /** Optional email sign-in (magic links). false hides and refuses it. */
  DNA_AUTH_ENABLED: bool(true),
  DNA_AUTH_TOKEN_TTL_MIN: z.coerce.number().int().min(5).max(60).default(15),
  /** Sign-in link requests allowed per email address / per client IP within one token lifetime window. */
  DNA_AUTH_MAX_PER_EMAIL: z.coerce.number().int().min(1).max(50).default(3),
  DNA_AUTH_MAX_PER_IP: z.coerce.number().int().min(1).max(500).default(10),
  /** Test only: return the sign-in link in the API response. Refused when NODE_ENV=production. */
  DNA_EMAIL_DEV_EXPOSE: bool(false),
  NODE_ENV: z.string().optional(),
}).superRefine((c, ctx) => {
  if (c.DNA_EMAIL_DEV_EXPOSE && c.NODE_ENV === "production") ctx.addIssue({ code: "custom", path: ["DNA_EMAIL_DEV_EXPOSE"], message: "must not be enabled when NODE_ENV=production (it would let anyone sign in as any email)" });
  if (c.RESEND_API_KEY && !c.DNA_EMAIL_FROM) ctx.addIssue({ code: "custom", path: ["DNA_EMAIL_FROM"], message: "is required when RESEND_API_KEY is set" });
  if (c.RESEND_API_KEY && !c.DNA_APP_URL) ctx.addIssue({ code: "custom", path: ["DNA_APP_URL"], message: "is required when RESEND_API_KEY is set (links in emails use it)" });
});

export type DnaConfig = z.infer<typeof schema>;

/**
 * NODE_ENV read at runtime from the validated config. Bundlers inline
 * `process.env.NODE_ENV`, so guards that must agree with config validation use this.
 */
export const isProduction = () => dnaConfig().NODE_ENV === "production";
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
