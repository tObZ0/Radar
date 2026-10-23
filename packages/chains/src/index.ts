import { defineChain, getAddress, isAddress, type Address, type Chain } from "viem";
import { CHAINS, type ChainConfig, type DexDeployment } from "./registry";

export * from "./registry";

type Env = Record<string, string | undefined>;

const envKey = (slug: string) => slug.toUpperCase().replace(/-/g, "_");

/**
 * Apply environment overrides to the static registry. Overrides let operators
 * plug in private RPCs and verified addresses without code changes.
 *   RPC_URL_<SLUG>            comma-separated HTTP RPC URLs (take precedence)
 *   WS_URL_<SLUG>             WebSocket RPC URL
 *   EXPLORER_URL_<SLUG>       explorer base URL
 *   BLOCKSCOUT_API_<SLUG>     Blockscout API base (…/api)
 *   WRAPPED_NATIVE_<SLUG>     wrapped native token address
 *   DEXES_<SLUG>              JSON array of DexDeployment
 */
export function resolveChain(base: ChainConfig, env: Env = {}): ChainConfig {
  const k = envKey(base.slug);
  const c: ChainConfig = { ...base, indexing: [...base.indexing], dexes: [...base.dexes] };
  const rpc = env[`RPC_URL_${k}`];
  if (rpc) c.rpcUrls = [...rpc.split(",").map((s) => s.trim()).filter(Boolean), ...base.rpcUrls];
  const ws = env[`WS_URL_${k}`];
  if (ws) c.wsUrls = [ws];
  const explorer = env[`EXPLORER_URL_${k}`];
  if (explorer) c.explorerUrl = explorer.replace(/\/$/, "");
  const bs = env[`BLOCKSCOUT_API_${k}`];
  if (bs) c.indexing = [{ kind: "blockscout", apiUrl: bs }, ...c.indexing.filter((i) => i.kind !== "blockscout")];
  const wn = env[`WRAPPED_NATIVE_${k}`];
  if (wn && isAddress(wn)) c.wrappedNative = getAddress(wn);
  const dexes = env[`DEXES_${k}`];
  if (dexes) {
    try {
      const parsed = JSON.parse(dexes) as DexDeployment[];
      const valid = parsed.filter((d) => isAddress(d.factory) && (d.kind === "uniswap-v2" || d.kind === "uniswap-v3"));
      c.dexes = [...c.dexes, ...valid];
      if (valid.length) c.features = { ...c.features, dex: true };
    } catch {
      // ignore malformed override; surfaced by env validation in apps
    }
  }
  return c;
}

let cache: { env: Env; chains: ChainConfig[] } | undefined;

export function getChains(env: Env = typeof process !== "undefined" ? process.env : {}): ChainConfig[] {
  if (cache && cache.env === env) return cache.chains;
  const chains = CHAINS.map((c) => resolveChain(c, env));
  cache = { env, chains };
  return chains;
}

export function getChain(idOrSlug: number | string, env?: Env): ChainConfig | undefined {
  const chains = getChains(env);
  if (typeof idOrSlug === "number") return chains.find((c) => c.id === idOrSlug);
  const s = idOrSlug.toLowerCase();
  if (/^\d+$/.test(s)) return chains.find((c) => c.id === Number(s));
  return chains.find((c) => c.slug === s);
}

export function requireChain(idOrSlug: number | string, env?: Env): ChainConfig {
  const c = getChain(idOrSlug, env);
  if (!c) throw new UnsupportedChainError(String(idOrSlug));
  return c;
}

export class UnsupportedChainError extends Error {
  constructor(public readonly chain: string) {
    super(`Unsupported chain: ${chain}`);
    this.name = "UnsupportedChainError";
  }
}

export const DEFAULT_CHAIN_SLUG = "robinhood";

export function toViemChain(c: ChainConfig): Chain {
  return defineChain({
    id: c.id,
    name: c.name,
    nativeCurrency: c.nativeCurrency,
    rpcUrls: { default: { http: c.rpcUrls, webSocket: c.wsUrls.length ? c.wsUrls : undefined } },
    blockExplorers: { default: { name: "Explorer", url: c.explorerUrl } },
    contracts: c.multicall3 ? { multicall3: { address: c.multicall3 } } : undefined,
    testnet: c.testnet,
  });
}

export const explorerTx = (c: ChainConfig, hash: string) => `${c.explorerUrl}/tx/${hash}`;
export const explorerAddress = (c: ChainConfig, a: string) => `${c.explorerUrl}/address/${a}`;
export const explorerBlock = (c: ChainConfig, n: number | bigint) => `${c.explorerUrl}/block/${n}`;

/** Strict EVM address parse: returns checksummed address or null. Rejects bad mixed-case checksums. */
export function parseAddress(input: string): Address | null {
  const s = input.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(s)) return null;
  if (!isAddress(s, { strict: true })) {
    // all-lowercase / all-uppercase are valid non-checksummed forms
    const body = s.slice(2);
    if (body !== body.toLowerCase() && body !== body.toUpperCase()) return null;
  }
  return getAddress(s.toLowerCase());
}

export function isTxHash(input: string): input is `0x${string}` {
  return /^0x[0-9a-fA-F]{64}$/.test(input.trim());
}

export function isStablecoin(c: ChainConfig, a: string): boolean {
  return c.stablecoins.some((s) => s.address.toLowerCase() === a.toLowerCase());
}
