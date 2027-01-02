'use client';
import type { Network, RiskFlag } from '@sealpad/core';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { RISK_LABEL, sealLabel, shortAddress, sol, usd } from '@/lib/format';
import { coinPath } from '@/lib/site';
import type { CoinSummary } from '@/server/solana';
import { Status } from './status';

const FILTERS = {
  all: ['All coins', () => true],
  valid: ['Valid seal', (c: CoinSummary) => c.seal === 'valid'],
  problem: ['Failed or not fully checked', (c: CoinSummary) => c.seal === 'failed' || c.seal === 'incomplete'],
  none: ['No seal', (c: CoinSummary) => c.seal === 'none'],
} as const satisfies Record<string, readonly [string, (c: CoinSummary) => boolean]>;

const SHOWN_FLAGS = ['mint-authority', 'liquidity', 'top-holders'];

function otherRisks(flags: RiskFlag[]): string | undefined {
  const high = flags.filter((f) => f.level === 'high' && !SHOWN_FLAGS.includes(f.id));
  return high.length ? high.map((f) => f.title).join(', ') : undefined;
}

export function ScreenerView({ network }: { network: Network }) {
  const [coins, setCoins] = useState<CoinSummary[]>();
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<keyof typeof FILTERS>('all');

  const load = useCallback(() => {
    setFailed(false);
    fetch(`/api/coins/${network}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((d: { coins: CoinSummary[] }) => setCoins(d.coins))
      .catch(() => setFailed(true));
  }, [network]);
  useEffect(load, [load]);

  const shown = coins?.filter(FILTERS[filter][1]);
  const other: Network = network === 'devnet' ? 'mainnet' : 'devnet';

  return (
    <>
      <div className="row section">
        <div>
          <label htmlFor="seal-filter">Seal</label>
          <select id="seal-filter" value={filter} onChange={(e) => setFilter(e.target.value as keyof typeof FILTERS)}>
            {Object.entries(FILTERS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </div>
        <p className="muted">
          Showing Solana {network}. <Link href={`/screener?network=${other}`}>Show {other}</Link>
        </p>
      </div>
      {failed ? (
        <div className="notice bad" role="alert">
          <p>The coin list could not be loaded.</p>
          <button onClick={load}>Try again</button>
        </div>
      ) : !shown ? (
        <p className="muted" role="status">Loading coins and checking seals…</p>
      ) : !shown.length ? (
        <p>{coins!.length ? 'No coins match this filter.' : <>No coins are published on {network} yet. <Link href="/launch">Launch one</Link>.</>}</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Coin</th><th>Seal</th>
                <th className="num">Price</th><th className="num">Market cap</th><th className="num">Volume, 24h</th>
                <th>Mint authority</th><th>Liquidity</th><th>Top holders</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => {
                const extra = otherRisks(c.flags);
                return (
                  <tr key={c.mint}>
                    <td>
                      <Link href={coinPath(c.mint, network)}>{c.ticker ?? shortAddress(c.mint)}</Link>
                      <div className="small muted">{c.name ?? 'Name not read'}</div>
                      <div className="small mono" title={c.mint}>{shortAddress(c.mint)}</div>
                      {extra && <div className="small"><Status value={['High risk', 'bad']} />: {extra}</div>}
                    </td>
                    <td><Status value={sealLabel(c.seal, c.walletTie)} /></td>
                    <td className="num">{usd(c.market?.priceUsd) ?? sol(c.market?.priceSol) ?? '–'}</td>
                    <td className="num">{usd(c.market?.marketCapUsd) ?? sol(c.market?.marketCapSol) ?? '–'}</td>
                    <td className="num">{usd(c.market?.volume24hUsd) ?? '–'}</td>
                    {SHOWN_FLAGS.map((id) => {
                      const f = c.flags.find((x) => x.id === id)!;
                      return <td key={id} title={f.summary}><Status value={RISK_LABEL[f.level]} /></td>;
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
