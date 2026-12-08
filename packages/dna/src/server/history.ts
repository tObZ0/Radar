import { ProviderError } from "@radar/core";
import { prisma, type Prisma } from "@radar/db";
import { AlchemyHistorySource } from "../sources/alchemy";
import { DemoHistorySource } from "../sources/demo";
import { ExplorerHistorySource } from "../sources/explorer";
import type { FetchOptions, HistorySource } from "../sources/types";
import type { Coverage, NetworkContext, WalletHistory } from "../types";
import { dnaConfig } from "./config";

export function historySourceFor(n: NetworkContext): HistorySource {
  if (n.demo) return new DemoHistorySource();
  const cfg = dnaConfig();
  const alchemy = cfg.ALCHEMY_API_KEY ? new AlchemyHistorySource(cfg.ALCHEMY_API_KEY) : null;
  const explorer = new ExplorerHistorySource();
  if (cfg.DNA_HISTORY_PROVIDER === "alchemy") {
    if (!alchemy) throw new ProviderError("PROVIDER_NOT_CONFIGURED", "DNA_HISTORY_PROVIDER=alchemy but ALCHEMY_API_KEY is not set");
    if (!alchemy.supports(n)) throw new ProviderError("UNSUPPORTED", `Alchemy does not support ${n.name}`);
    return alchemy;
  }
  if (cfg.DNA_HISTORY_PROVIDER === "auto" && alchemy?.supports(n)) return alchemy;
  if (!explorer.supports(n)) throw new ProviderError("PROVIDER_NOT_CONFIGURED", `No history provider is configured for ${n.name}. Set ALCHEMY_API_KEY or ETHERSCAN_API_KEY.`);
  return explorer;
}

type StoredCoverage = Coverage & { requestedPages?: number };

/**
 * Raw history with a short-lived database cache. Cached history is reused
 * only if it was fetched with at least as many pages as now requested.
 */
export async function getHistory(n: NetworkContext, address: string, opts: FetchOptions & { force?: boolean; maxPages: number }): Promise<{ history: WalletHistory; cached: boolean; source: string }> {
  const cfg = dnaConfig();
  const a = address.toLowerCase();
  if (!opts.force && !n.demo) {
    const row = await prisma.dnaRawHistory.findUnique({ where: { chainId_address: { chainId: n.chainId, address: a } } });
    const cov = row?.coverage as StoredCoverage | undefined;
    if (row && cov && Date.now() - row.fetchedAt.getTime() < cfg.DNA_RAW_TTL_MIN * 60_000 && (cov.complete || (cov.requestedPages ?? 0) >= opts.maxPages)) {
      return {
        history: { wallet: a, network: n, txs: row.txs as never, tokenTransfers: row.tokenTransfers as never, internalTransfers: row.internalTransfers as never, coverage: cov },
        cached: true,
        source: row.provider,
      };
    }
  }
  const src = historySourceFor(n);
  const history = await src.fetch(a, n, opts);
  if (!n.demo) {
    const coverage: StoredCoverage = { ...history.coverage, requestedPages: opts.maxPages };
    const payload = { txs: history.txs, tokenTransfers: history.tokenTransfers, internalTransfers: history.internalTransfers };
    const sizeBytes = JSON.stringify(payload).length;
    const data = { provider: src.name, fetchedAt: new Date(), coverage: coverage as unknown as Prisma.InputJsonValue, txs: history.txs as unknown as Prisma.InputJsonValue, tokenTransfers: history.tokenTransfers as unknown as Prisma.InputJsonValue, internalTransfers: history.internalTransfers as unknown as Prisma.InputJsonValue, sizeBytes };
    await prisma.dnaRawHistory.upsert({ where: { chainId_address: { chainId: n.chainId, address: a } }, create: { chainId: n.chainId, address: a, ...data }, update: data });
  }
  return { history, cached: false, source: src.name };
}
