export * from "./http";
export * from "./blocks";
export * from "./market";
export * from "./ord";
import { BitcoinCoreSource, EsploraSource, type BlockSource } from "./blocks";
import { MagicEdenMarket, NoMarket, type MarketProvider } from "./market";

/** Block source from env: BITCOIN_RPC_URL (preferred) or ESPLORA_URL. */
export function blockSourceFromEnv(env: NodeJS.ProcessEnv = process.env): BlockSource {
  if (env.BITCOIN_RPC_URL) {
    const u = new URL(env.BITCOIN_RPC_URL);
    const user = env.BITCOIN_RPC_USER || decodeURIComponent(u.username);
    const pass = env.BITCOIN_RPC_PASSWORD || decodeURIComponent(u.password);
    u.username = "";
    u.password = "";
    return new BitcoinCoreSource(u.toString(), user ? { user, pass } : undefined);
  }
  return new EsploraSource(env.ESPLORA_URL || "https://mempool.space/api", {
    concurrency: Number(env.ESPLORA_CONCURRENCY || 4),
    minIntervalMs: Number(env.ESPLORA_MIN_INTERVAL_MS || 60),
  });
}

export function marketFromEnv(env: NodeJS.ProcessEnv = process.env): MarketProvider {
  const which = (env.MARKET_PROVIDER || "magiceden").toLowerCase();
  if (which === "none") return new NoMarket();
  return new MagicEdenMarket(env.MAGICEDEN_API_URL || "https://api-mainnet.magiceden.dev", env.MAGICEDEN_API_KEY || undefined);
}
