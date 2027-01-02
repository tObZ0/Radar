'use client';
import type { CheckReport, Network } from '@sealpad/core';
import { useEffect, useState } from 'react';
import { checkCoin, loadPublished } from '@/lib/check-coin';
import { download } from '@/lib/download';
import { sealLabel } from '@/lib/format';
import type { CoinSummary } from '@/server/solana';
import { CheckList } from './check-list';
import { MarketFacts, RiskList } from './market-and-risk';
import { Status } from './status';

export function CoinView({ mint, network }: { mint: string; network: Network }) {
  const [published, setPublished] = useState<Awaited<ReturnType<typeof loadPublished>>>();
  const [report, setReport] = useState<CheckReport>();
  const [summary, setSummary] = useState<CoinSummary>();
  const [summaryError, setSummaryError] = useState(false);

  useEffect(() => {
    let live = true;
    void loadPublished(network, mint).then(async (p) => {
      const r = await checkCoin({ network, mint, bundle: p.bundle, bundleMissing: p.missing });
      if (live) {
        setPublished(p);
        setReport(r);
      }
    });
    fetch(`/api/coins/${network}/${mint}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((s: CoinSummary) => live && setSummary(s))
      .catch(() => live && setSummaryError(true));
    return () => {
      live = false;
    };
  }, [mint, network]);

  const name = summary?.name ?? report?.record?.name;
  const ticker = summary?.ticker ?? report?.record?.ticker;
  const hasRecord = Boolean(published?.text);

  return (
    <>
      <section className="section">
        <h1>{name ?? 'Coin'} {ticker && <span className="muted">{ticker}</span>}</h1>
        <p className="mono">{mint}</p>
        <p data-testid="seal">
          {report ? <Status value={sealLabel(hasRecord ? report.seal : 'none', report.walletTie)} /> : 'Checking the seal…'}
          <span className="muted"> · Solana {network}{summary?.venue && ` · ${summary.venue}`}</span>
        </p>
      </section>

      <section className="section" aria-busy={!report}>
        <h2>The five checks</h2>
        <p className="hint">Done just now in your browser, from the published record and Solana.</p>
        {report ? <CheckList report={report} /> : <p className="muted">Loading the published record…</p>}
        {published?.text && (
          <button onClick={() => download(`${mint}.sealpad.json`, published.text!)}>Download record</button>
        )}
      </section>

      <section className="section" aria-busy={!summary && !summaryError}>
        <h2>Market</h2>
        {summary ? <MarketFacts market={summary.market} problem={summary.marketProblem} /> : <Waiting failed={summaryError} />}
      </section>

      <section className="section">
        <h2>Risk flags</h2>
        <p className="hint">These are separate from the seal. A coin can have a valid seal and still be high risk.</p>
        {summary ? <RiskList flags={summary.flags} /> : <Waiting failed={summaryError} />}
      </section>
    </>
  );
}

const Waiting = ({ failed }: { failed: boolean }) => (
  <p className="muted">{failed ? 'This could not be loaded. Reload the page to try again.' : 'Loading…'}</p>
);
