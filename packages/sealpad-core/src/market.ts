import type { ChainCoin } from './chain';

/** Each value is left out when it is not known. Nothing is estimated. */
export interface Market {
  source: 'DexScreener' | 'launch curve';
  priceUsd?: number;
  priceSol?: number;
  marketCapUsd?: number;
  marketCapSol?: number;
  liquidityUsd?: number;
  liquiditySol?: number;
  volume24hUsd?: number;
  change24hPercent?: number;
  url?: string;
}

interface Pair {
  url?: string;
  baseToken?: { address?: string };
  priceUsd?: string;
  marketCap?: number;
  fdv?: number;
  liquidity?: { usd?: number };
  volume?: { h24?: number };
  priceChange?: { h24?: number };
}

const num = (x: unknown): number | undefined => {
  const n = typeof x === 'string' && x !== '' ? Number(x) : x;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
};

/** Mainnet only. Returns the deepest pair per mint. Takes up to 30 mints. */
export async function dexScreener(mints: string[]): Promise<Map<string, Market>> {
  const out = new Map<string, Market>();
  if (!mints.length) return out;
  const res = await fetch(
    `https://api.dexscreener.com/tokens/v1/solana/${mints.slice(0, 30).join(',')}`,
    { signal: AbortSignal.timeout(10_000) },
  );
  if (!res.ok) throw new Error(`DexScreener HTTP ${res.status}`);
  const pairs = (await res.json()) as Pair[];
  const depth = (p: Pair) => p.liquidity?.usd ?? 0;
  for (const p of [...pairs].sort((a, b) => depth(b) - depth(a))) {
    const mint = p.baseToken?.address;
    if (!mint || out.has(mint)) continue;
    out.set(mint, {
      source: 'DexScreener',
      priceUsd: num(p.priceUsd),
      marketCapUsd: num(p.marketCap ?? p.fdv),
      liquidityUsd: num(p.liquidity?.usd),
      volume24hUsd: num(p.volume?.h24),
      change24hPercent: num(p.priceChange?.h24),
      url: p.url?.startsWith('https://dexscreener.com/') ? p.url : undefined,
    });
  }
  return out;
}

export function curveMarket(coin: ChainCoin): Market | undefined {
  const c = coin.curve;
  if (!c || c.complete || c.priceSol === undefined) return undefined;
  return {
    source: 'launch curve',
    priceSol: c.priceSol,
    marketCapSol: c.priceSol * (Number(coin.supply) / 10 ** coin.decimals),
    liquiditySol: c.liquiditySol,
  };
}
