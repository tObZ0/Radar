'use client';
import { useEffect, useState } from 'react';
import { DEFAULT_NETWORK } from '@/lib/site';
import type { CoinSummary } from '@/server/solana';

let request: Promise<CoinSummary[]> | undefined;

/** The home page's sections share one request. Undefined while loading, null if it failed. */
export function useCoins(): CoinSummary[] | null | undefined {
  const [coins, setCoins] = useState<CoinSummary[] | null>();
  useEffect(() => {
    let live = true;
    request ??= fetch(`/api/coins/${DEFAULT_NETWORK}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((d: { coins: CoinSummary[] }) => d.coins)
      // Ask again on the next visit to the page.
      .finally(() => setTimeout(() => (request = undefined), 30_000));
    request.then((c) => live && setCoins(c), () => live && setCoins(null));
    return () => {
      live = false;
    };
  }, []);
  return coins;
}
