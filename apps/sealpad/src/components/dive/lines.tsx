'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { sealLabel, shortAddress } from '@/lib/format';
import { coinPath, DEFAULT_NETWORK } from '@/lib/site';
import type { CoinSummary } from '@/server/solana';

/** The newest coins, each on a line as long as the number of checks it passes. */
export function Lines() {
  const [coins, setCoins] = useState<CoinSummary[] | null>();
  useEffect(() => {
    const stop = new AbortController();
    fetch(`/api/coins/${DEFAULT_NETWORK}`, { signal: stop.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((d: { coins: CoinSummary[] }) => setCoins(d.coins), () => !stop.signal.aborted && setCoins(null));
    return () => stop.abort();
  }, []);

  if (coins === undefined) return <p role="status">Loading coins and checking their seals…</p>;
  if (coins === null) return <p>The coins could not be loaded. That says nothing about any coin.</p>;
  if (!coins.length) return <p>No coins on {DEFAULT_NETWORK} yet. <Link href="/launch">Launch the first one.</Link></p>;
  return (
    <ul className="lines">
      {coins.slice(0, 6).map((c) => {
        const [label, tone] = sealLabel(c.seal);
        return (
          <li key={c.mint} style={{ '--passed': c.passed } as React.CSSProperties} data-tone={tone}>
            <i aria-hidden="true" />
            <Link href={coinPath(c.mint, DEFAULT_NETWORK)}>
              <strong>{c.ticker ?? shortAddress(c.mint)}</strong>
              <span>{c.passed} of 5 pass</span>
              <span>{label}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
