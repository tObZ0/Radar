import { ProviderError } from "@radar/core";
import { prisma, type Prisma } from "@radar/db";
import { AlchemyHistorySource } from "../sources/alchemy";
import { DemoHistorySource } from "../sources/demo";
import { ExplorerHistorySource } from "../sources/explorer";
import { GoldRushHistorySource } from "../sources/goldrush";
import { MoralisHistorySource } from "../sources/moralis";
import type { FetchOptions, HistorySource } from "../sources/types";
import type { Coverage, NetworkContext, WalletHistory } from "../types";
import { dnaConfig, type DnaConfig } from "./config";

/** Configured live history sources, in auto-mode preference order. */
export function configuredHistorySources(cfg: DnaConfig = dnaConfig(), env: Record<string, string | undefined> = process.env): HistorySource[] {
  const out: HistorySource[] = [];
  if (cfg.ALCHEMY_API_KEY) out.push(new AlchemyHistorySource(cfg.ALCHEMY_API_KEY));
  if (cfg.GOLDRUSH_API_KEY) out.push(new GoldRushHistorySource(cfg.GOLDRUSH_API_KEY));
  if (cfg.MORALIS_API_KEY) out.push(new MoralisHistorySource(cfg.MORALIS_API_KEY));
  out.push(new ExplorerHistorySource(env));
  return out;
}

const KEY_FOR: Record<string, string> = { alchemy: "ALCHEMY_API_KEY", goldrush: "GOLDRUSH_API_KEY", moralis: "MORALIS_API_KEY" };

/**
 * The history source for a network. A pinned DNA_HISTORY_PROVIDER fails
 * loudly when unconfigured or unsupported; auto picks the first configured
 * provider that supports the network (alchemy, goldrush, moralis, explorer).
 */
export function historySourceFor(n: NetworkContext, cfg: DnaConfig = dnaConfig(), env: Record<string, string | undefined> = process.env): HistorySource {
  if (n.demo) return new DemoHistorySource();
  const sources = configuredHistorySources(cfg, env);
  const pinned = cfg.DNA_HISTORY_PROVIDER;
  if (pinned !== "auto") {
    const s = sources.find((x) => x.name === pinned);
    if (!s) throw new ProviderError("PROVIDER_NOT_CONFIGURED", `DNA_HISTORY_PROVIDER=${pinned} but ${KEY_FOR[pinned] ?? "its key"} is not set`);
    if (!s.supports(n)) throw new ProviderError(pinned === "explorer" ? "PROVIDER_NOT_CONFIGURED" : "UNSUPPORTED", pinned === "explorer" ? `No explorer is configured for ${n.name}. Set ETHERSCAN_API_KEY.` : `${pinned} does not support ${n.name}`);
    return s;
  }
  const s = sources.find((x) => x.supports(n));
  if (!s) throw new ProviderError("PROVIDER_NOT_CONFIGURED", `No history provider is configured for ${n.name}. Set ALCHEMY_API_KEY, GOLDRUSH_API_KEY, MORALIS_API_KEY or ETHERSCAN_API_KEY.`);
  return s;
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
