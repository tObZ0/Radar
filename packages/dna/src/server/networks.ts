import { getChain, getChains, type ChainConfig } from "@radar/chains";
import { explorerProviders } from "@radar/core";
import { prisma } from "@radar/db";
import { DEMO_CHAIN_ID, DEMO_NETWORK } from "../sources/demo";
import { ALCHEMY_NETWORKS } from "../sources/alchemy";
import { GECKO_NETWORKS } from "../sources/geckoterminal";
import { GOLDRUSH_CHAINS } from "../sources/goldrush";
import { MORALIS_CHAINS } from "../sources/moralis";
import { LLAMA_CHAINS } from "../sources/defillama";
import type { NetworkContext } from "../types";
import { dnaConfig } from "./config";

/** Networks Wallet DNA offers, in display order. Ethereum and Base first. */
export const DNA_NETWORK_ORDER = ["ethereum", "base", "arbitrum", "optimism", "polygon", "bsc", "avalanche", "robinhood"];

export interface NetworkInfo {
  slug: string;
  chainId: number;
  name: string;
  shortName: string;
  color: string;
  demo: boolean;
  /** live: history provider configured; unconfigured: needs a key; demo: synthetic */
  status: "live" | "unconfigured" | "demo";
  historyProviders: string[];
  priceProvider: string | null;
  explorerUrl: string;
  notes: string[];
}

export function toNetworkContext(c: ChainConfig): NetworkContext {
  return {
    chainId: c.id,
    slug: c.slug,
    name: c.name,
    nativeSymbol: c.nativeCurrency.symbol,
    wrappedNative: c.wrappedNative?.toLowerCase(),
    stablecoins: c.stablecoins.map((s) => ({ address: s.address.toLowerCase(), symbol: s.symbol, decimals: s.decimals })),
    explorerUrl: c.explorerUrl,
  };
}

export function listNetworks(env: Record<string, string | undefined> = process.env): NetworkInfo[] {
  const cfg = dnaConfig(env);
  const chains = getChains(env);
  const out: NetworkInfo[] = [];
  for (const slug of DNA_NETWORK_ORDER) {
    const c = chains.find((x) => x.slug === slug);
    if (!c || !c.features.walletHistory) continue;
    const explorers = explorerProviders(c, env).map((p) => p.name);
    // Auto-mode preference order; the first entry is the one used.
    const byProvider: Record<"alchemy" | "goldrush" | "moralis" | "explorer", string[]> = {
      alchemy: cfg.ALCHEMY_API_KEY && ALCHEMY_NETWORKS[c.id] ? ["alchemy"] : [],
      goldrush: cfg.GOLDRUSH_API_KEY && GOLDRUSH_CHAINS[c.id] ? ["goldrush"] : [],
      moralis: cfg.MORALIS_API_KEY && MORALIS_CHAINS[c.id] ? ["moralis"] : [],
      explorer: explorers,
    };
    const providers = cfg.DNA_HISTORY_PROVIDER === "auto" ? [...byProvider.alchemy, ...byProvider.goldrush, ...byProvider.moralis, ...byProvider.explorer] : byProvider[cfg.DNA_HISTORY_PROVIDER];
    const notes = [...(c.notes ?? [])];
    if (byProvider.goldrush.length && providers[0] === "goldrush") notes.push("GoldRush history has no internal transfers: native value received from contracts is not visible.");
    if (LLAMA_CHAINS[c.id] && cfg.DNA_PRICE_PROVIDER !== "none" && (cfg.DNA_VOLUME_PROVIDER === "none" || !GECKO_NETWORKS[c.id])) notes.push("No DEX volume source is configured: post-entry volume change is unavailable.");
    if (!LLAMA_CHAINS[c.id]) notes.push("No historical price source covers this network yet: USD values, PnL and early-entry metrics will be unavailable.");
    if (!c.stablecoins.length || !c.wrappedNative) notes.push("Stablecoin or wrapped-native addresses are not verified for this network, so fewer swaps can be valued.");
    out.push({
      slug: c.slug,
      chainId: c.id,
      name: c.name,
      shortName: c.shortName,
      color: c.color,
      demo: false,
      status: providers.length ? "live" : "unconfigured",
      historyProviders: providers,
      priceProvider: cfg.DNA_PRICE_PROVIDER === "defillama" && LLAMA_CHAINS[c.id] ? "defillama" : null,
      explorerUrl: c.explorerUrl,
      notes,
    });
  }
  if (cfg.DNA_DEMO_ENABLED) {
    out.push({ slug: "demo", chainId: DEMO_CHAIN_ID, name: DEMO_NETWORK.name, shortName: "Demo", color: "#8b5cf6", demo: true, status: "demo", historyProviders: ["demo-generator"], priceProvider: "demo-market", explorerUrl: "", notes: ["Synthetic wallets and prices for evaluating the product. Not real on-chain data."] });
  }
  return out;
}

export function resolveNetwork(slugOrId: string | number, env: Record<string, string | undefined> = process.env): NetworkContext | null {
  if (slugOrId === "demo" || slugOrId === DEMO_CHAIN_ID || slugOrId === String(DEMO_CHAIN_ID)) return dnaConfig(env).DNA_DEMO_ENABLED ? DEMO_NETWORK : null;
  const allowed = new Set(listNetworks(env).map((n) => n.slug));
  const c = getChain(slugOrId, env);
  if (!c || !allowed.has(c.slug)) return null;
  return toNetworkContext(c);
}

export const networkSlug = (chainId: number) => (chainId === DEMO_CHAIN_ID ? "demo" : getChain(chainId)?.slug ?? String(chainId));

export interface CrossNetworkEntry {
  slug: string;
  name: string;
  chainId: number;
  analysed: boolean;
  /** Present when analysed: headline figures of the stored profile. */
  summary?: { generatedAt: string; engineVersion: string; totalTxs: number; swaps: number; closedPositions: number; realizedPnlUsd: number | null; winRate: number | null };
  /** Not analysed: whether a history provider is configured for it. */
  available: boolean;
}

/**
 * The same address on the other networks: stored profiles first, then live
 * networks it has not been analysed on. Demo and live data never mix: a demo
 * profile lists nothing, and demo profiles are never listed for a live one.
 */
export async function otherNetworks(chainId: number, address: string, env: Record<string, string | undefined> = process.env): Promise<CrossNetworkEntry[]> {
  if (chainId === DEMO_CHAIN_ID) return [];
  const a = address.toLowerCase();
  const rows = await prisma.dnaProfile.findMany({
    where: { address: a, chainId: { not: chainId }, dataMode: "LIVE" },
    select: { chainId: true, generatedAt: true, engineVersion: true, totalTxs: true, swaps: true, closedPositions: true, realizedPnlUsd: true, winRate: true },
  });
  const nets = listNetworks(env).filter((n) => !n.demo && n.chainId !== chainId);
  const analysed = rows
    .map((r): CrossNetworkEntry | null => {
      const n = nets.find((x) => x.chainId === r.chainId);
      return n
        ? { slug: n.slug, name: n.name, chainId: n.chainId, analysed: true, available: n.status === "live", summary: { generatedAt: r.generatedAt.toISOString(), engineVersion: r.engineVersion, totalTxs: r.totalTxs, swaps: r.swaps, closedPositions: r.closedPositions, realizedPnlUsd: r.realizedPnlUsd, winRate: r.winRate } }
        : null;
    })
    .filter((x): x is CrossNetworkEntry => x !== null)
    .sort((x, y) => (y.summary!.totalTxs ?? 0) - (x.summary!.totalTxs ?? 0));
  const rest = nets.filter((n) => !analysed.some((x) => x.chainId === n.chainId)).map((n) => ({ slug: n.slug, name: n.name, chainId: n.chainId, analysed: false, available: n.status === "live" }));
  return [...analysed, ...rest];
}
