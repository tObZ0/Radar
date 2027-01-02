import 'server-only';
import {
  algorithms, curveMarket, decodeBundle, dexScreener, httpRpc, readCoin, readHolders, riskFlags, runChecks,
  type Bundle, type ChainCoin, type ChainInput, type Market, type Network, type RiskFlag, type Rpc, type SealStatus,
} from '@sealpad/core';
import { store } from './store';

export const rpcUrl = (network: Network): string =>
  network === 'mainnet'
    ? process.env.SEALPAD_RPC_MAINNET || 'https://api.mainnet-beta.solana.com'
    : process.env.SEALPAD_RPC_DEVNET || 'https://api.devnet.solana.com';

export const rpcFor = (network: Network): Rpc => httpRpc(rpcUrl(network));

/** The endpoint may contain an API key, so errors shown to visitors never do. */
const publicReason = (e: unknown) =>
  e instanceof Error && /too many|429|rate/i.test(e.message)
    ? 'Solana is rate limiting this site. Try again shortly.'
    : 'Solana could not be reached.';

export async function readChain(network: Network, mint: string, pool?: string): Promise<ChainInput> {
  try {
    const read = await readCoin(rpcFor(network), mint, pool);
    return read.kind === 'found' ? read : { kind: 'missing', network };
  } catch (e) {
    return { kind: 'unavailable', reason: publicReason(e) };
  }
}

/** What Screener and Coin pages show besides the five checks. */
export interface CoinSummary {
  mint: string;
  network: Network;
  name?: string;
  ticker?: string;
  venue?: string;
  seal: SealStatus | 'none';
  /** Signature schemes of the published record. */
  signedWith?: string;
  market?: Market;
  marketProblem?: string;
  flags: RiskFlag[];
}

function summarize(
  network: Network,
  mint: string,
  bundle: Bundle | undefined,
  chain: ChainInput,
  dex: Market | undefined,
  marketProblem: string | undefined,
  holders: Awaited<ReturnType<typeof readHolders>> | undefined,
): CoinSummary {
  const coin = chain.kind === 'found' ? chain.coin : undefined;
  const report = bundle && runChecks({ bundle, mint, chain });
  // DexScreener gives no liquidity for coins still on their launch curve.
  const curve = coin && curveMarket(coin);
  const market = dex ? { ...dex, liquiditySol: curve?.liquiditySol } : curve;
  return {
    mint,
    network,
    name: coin?.name ?? report?.record?.name,
    ticker: coin?.ticker ?? report?.record?.ticker,
    venue: coin?.venue ?? report?.record?.venue,
    seal: report?.seal ?? 'none',
    signedWith: bundle && algorithms(bundle.publicKey),
    market,
    marketProblem: market ? undefined : (marketProblem ?? 'No market data for this coin yet.'),
    flags: riskFlags(coin, market, holders),
  };
}

async function marketFor(network: Network, mints: string[]) {
  if (network !== 'mainnet')
    return { markets: new Map<string, Market>(), problem: 'Market data is only available on mainnet.' };
  try {
    return { markets: await dexScreener(mints), problem: undefined };
  } catch {
    return { markets: new Map<string, Market>(), problem: 'The market data service did not answer.' };
  }
}

const holdersOf = (network: Network, coin: ChainCoin) =>
  readHolders(rpcFor(network), coin).catch(() => undefined);

export async function coinSummary(network: Network, mint: string): Promise<CoinSummary> {
  const saved = await store().getRecord(network, mint);
  const bundle = saved ? decodeBundle(saved) : undefined;
  const [chain, { markets, problem }] = await Promise.all([
    readChain(network, mint, bundle?.pool),
    marketFor(network, [mint]),
  ]);
  const holders = chain.kind === 'found' ? await holdersOf(network, chain.coin) : undefined;
  return summarize(network, mint, bundle, chain, markets.get(mint), problem, holders);
}

const SCREENER_LIMIT = 30;
const SCREENER_TTL_MS = 30_000;
const cache = new Map<Network, { at: number; value: Promise<CoinSummary[]> }>();

/**
 * Sealed coins, newest first. On mainnet, recent coins without a seal fill the
 * rest of the list so the two can be compared.
 */
export function screener(network: Network): Promise<CoinSummary[]> {
  const hit = cache.get(network);
  if (hit && Date.now() - hit.at < SCREENER_TTL_MS) return hit.value;
  const value = loadScreener(network);
  cache.set(network, { at: Date.now(), value });
  value.catch(() => cache.delete(network));
  return value;
}

async function loadScreener(network: Network): Promise<CoinSummary[]> {
  const sealed = await store().listRecords(network, SCREENER_LIMIT);
  const bundles = new Map<string, Bundle | undefined>(
    sealed.map((r) => [r.mint, decodeBundle(r.bundle)]),
  );
  if (network === 'mainnet')
    for (const mint of await recentCoins()) {
      if (bundles.size >= SCREENER_LIMIT) break;
      if (!bundles.has(mint)) bundles.set(mint, undefined);
    }
  const mints = [...bundles.keys()];
  const { markets, problem } = await marketFor(network, mints);
  return mapLimit(mints, 4, async (mint) => {
    const bundle = bundles.get(mint);
    const chain = await readChain(network, mint, bundle?.pool);
    const holders = chain.kind === 'found' ? await holdersOf(network, chain.coin) : undefined;
    return summarize(network, mint, bundle, chain, markets.get(mint), problem, holders);
  });
}

async function recentCoins(): Promise<string[]> {
  try {
    const res = await fetch('https://api.dexscreener.com/token-profiles/latest/v1', {
      signal: AbortSignal.timeout(8_000),
    });
    const list = (await res.json()) as { chainId?: string; tokenAddress?: string }[];
    return [...new Set(list.filter((t) => t.chainId === 'solana' && t.tokenAddress).map((t) => t.tokenAddress!))].slice(0, 12);
  } catch {
    return [];
  }
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]!);
      }
    }),
  );
  return out;
}
