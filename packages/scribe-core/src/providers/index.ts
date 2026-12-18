import { BitcoinCoreSource } from "./bitcoind";
import { EsploraSource } from "./esplora";
import { HiroIndexer, OrdIndexer, UnisatIndexer } from "./indexers";
import type { ChainSource, ProtocolIndexer } from "./types";

export * from "./types";
export * from "./http";
export { EsploraSource, BitcoinCoreSource, OrdIndexer, HiroIndexer, UnisatIndexer };

export type ProviderEnv = Record<string, string | undefined> & Partial<
  Record<"ESPLORA_URL" | "BITCOIN_RPC_URL" | "BITCOIN_RPC_USER" | "BITCOIN_RPC_PASSWORD" | "ORD_URL" | "HIRO_API_KEY" | "HIRO_API_URL" | "UNISAT_API_KEY" | "UNISAT_API_URL" | "INDEXER_PRIORITY", string | undefined>
>;

/**
 * Chain sources in priority order. Bitcoin Core (when configured) is preferred for blocks;
 * Esplora is always present for addresses, mempool and broadcast.
 */
export function chainSources(env: ProviderEnv = process.env): { primary: ChainSource; esplora: EsploraSource; all: ChainSource[] } {
  const esplora = new EsploraSource(env.ESPLORA_URL || "https://mempool.space/api");
  const all: ChainSource[] = [];
  if (env.BITCOIN_RPC_URL) {
    all.push(new BitcoinCoreSource(env.BITCOIN_RPC_URL, env.BITCOIN_RPC_USER ? { user: env.BITCOIN_RPC_USER, pass: env.BITCOIN_RPC_PASSWORD ?? "" } : undefined));
  }
  all.push(esplora);
  return { primary: all[0]!, esplora, all };
}

/** Configured protocol indexers, in priority order (INDEXER_PRIORITY=ord,unisat,hiro). */
export function protocolIndexers(env: ProviderEnv = process.env): ProtocolIndexer[] {
  const map: Record<string, ProtocolIndexer | null> = {
    ord: env.ORD_URL ? new OrdIndexer(env.ORD_URL) : null,
    unisat: env.UNISAT_API_KEY ? new UnisatIndexer(env.UNISAT_API_KEY, env.UNISAT_API_URL || undefined) : null,
    hiro: env.HIRO_API_KEY ? new HiroIndexer(env.HIRO_API_KEY, env.HIRO_API_URL || undefined) : null,
  };
  const order = (env.INDEXER_PRIORITY || "ord,unisat,hiro").split(",").map((s) => s.trim());
  return order.map((k) => map[k]).filter((x): x is ProtocolIndexer => !!x);
}

/** Try each indexer in order; return the first success with its source, or the collected reasons. */
export async function firstIndexer<T>(indexers: ProtocolIndexer[], fn: (i: ProtocolIndexer) => Promise<T>): Promise<{ ok: true; value: T; source: string } | { ok: false; reason: string }> {
  if (indexers.length === 0) return { ok: false, reason: "No protocol indexer configured (set ORD_URL, UNISAT_API_KEY or HIRO_API_KEY)." };
  const reasons: string[] = [];
  for (const i of indexers) {
    try {
      return { ok: true, value: await fn(i), source: i.name };
    } catch (e) {
      reasons.push(e instanceof Error ? e.message : String(e));
    }
  }
  return { ok: false, reason: reasons.join("; ") };
}
