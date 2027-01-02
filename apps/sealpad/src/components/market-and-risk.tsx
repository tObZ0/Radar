import type { Market, RiskFlag } from '@sealpad/core';
import { percent, RISK_LABEL, sol, usd } from '@/lib/format';
import { Status } from './status';

export function MarketFacts({ market, problem }: { market?: Market; problem?: string }) {
  if (!market) return <p className="muted">{problem ?? 'No market data.'}</p>;
  const facts: [string, string | undefined][] = [
    ['Price', usd(market.priceUsd) ?? sol(market.priceSol)],
    ['Market cap', usd(market.marketCapUsd) ?? sol(market.marketCapSol)],
    ['Liquidity', usd(market.liquidityUsd) ?? sol(market.liquiditySol)],
    ['Volume, 24 hours', usd(market.volume24hUsd)],
    ['Change, 24 hours', percent(market.change24hPercent)],
  ];
  return (
    <>
      <dl className="facts">
        {facts.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value ?? 'Not available'}</dd></div>
        ))}
      </dl>
      <p className="hint">
        Source: {market.url ? <a href={market.url} rel="noreferrer">{market.source}</a> : `the coin’s ${market.source} on Solana`}.
        {market.url && market.liquidityUsd === undefined && market.liquiditySol !== undefined && ' Liquidity is read from the launch curve on Solana.'}
      </p>
    </>
  );
}

export function RiskList({ flags }: { flags: RiskFlag[] }) {
  return (
    <ul className="checks" aria-label="Risk flags">
      {flags.map((f) => (
        <li key={f.id} data-risk={f.id} data-level={f.level}>
          <Status value={RISK_LABEL[f.level]} />
          <div><h3>{f.title}</h3><p>{f.summary}</p></div>
        </li>
      ))}
    </ul>
  );
}
