'use client';
import { decodeRecord, fingerprint, MintKey, parseResultCode, searchSecretFrom, type SearchResult } from '@sealpad/core';
import { useMemo, useState } from 'react';
import { HewnOption } from './hewn-option';
import type { Draft } from '@/lib/draft';
import { duration } from '@/lib/format';
import { useSearch } from '@/lib/use-search';

export function AddressStep({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  const suffix = useMemo(() => fingerprint(draft.bundle.signature), [draft.bundle]);
  const record = useMemo(() => decodeRecord(draft.bundle.record), [draft.bundle]);
  const secret = useMemo(() => searchSecretFrom(BigInt(`0x${draft.searchSecret}`)), [draft.searchSecret]);
  const mint = useMemo(
    () => (draft.mintSecret ? MintKey.importScalar(draft.mintSecret).address : undefined),
    [draft.mintSecret],
  );
  const found = mint ?? draft.launchedMint;
  const cores = typeof navigator === 'undefined' ? 4 : navigator.hardwareConcurrency || 4;
  const [threads, setThreads] = useState(Math.max(1, cores - 1));
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();

  function accept(r: SearchResult) {
    setError(undefined);
    try {
      onChange({ ...draft, mintSecret: MintKey.fromSearch(secret, r, suffix).exportScalar() });
      stop();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const { state, start, stop } = useSearch(accept);
  const expected = 58 ** suffix.length;
  const rate = state.seconds > 0 ? state.keys / state.seconds : 0;

  return (
    <section className="section">
      <h2>5. Contract address</h2>
      <p>
        Steps 2 to 4 are done: {record.name} ({record.ticker}) is sealed. Its fingerprint is{' '}
        <strong className="mono" data-testid="fingerprint">{suffix}</strong>.
      </p>
      <details className="section">
        <summary>Show the signed record</summary>
        <pre>{new TextDecoder().decode(draft.bundle.record)}</pre>
      </details>
      {found ? (
        <p>Address found: <strong className="mono" data-testid="mint">{found}</strong></p>
      ) : (
        <>
          <p>
            Now find an address that ends with it. That takes about {(expected / 1e9).toFixed(0)} billion tries on
            average. It is luck, so it can take several times longer or much less. Stopping loses nothing, because
            every try has the same chance.
          </p>
          <div className="field">
            <label htmlFor="threads">Processor threads to use</label>
            <select id="threads" value={threads} disabled={state.running} onChange={(e) => setThreads(Number(e.target.value))}>
              {Array.from({ length: cores }, (_, i) => <option key={i} value={i + 1}>{i + 1} of {cores}</option>)}
            </select>
          </div>
          <div className="row">
            {state.running ? (
              <button onClick={stop}>Stop searching</button>
            ) : (
              <button className="primary" onClick={() => void start(secret.point, suffix, threads)}>Search for an address</button>
            )}
          </div>
          {state.running && (
            <p role="status">
              {rate
                ? `${(rate / 1e6).toFixed(1)} million addresses per second. At this speed a search takes ${duration(expected / rate)} on average; this one has run for ${duration(state.seconds)}.`
                : 'Starting…'}
              {' '}Keep this tab open and in front.
            </p>
          )}
          {(error || state.error) && <p className="notice bad" role="alert">{error ?? state.error}</p>}
          <details className="section">
            <summary>Search faster on another computer</summary>
            <p>
              The command-line helper is several times faster than a browser. It only gets a public value, so
              whoever runs it cannot take the address. From the Sealpad source, in <code>packages/sealpad-grind</code>:
            </p>
            <pre data-testid="helper-command">{`cargo run --release -- ${secret.point} ${suffix}`}</pre>
            <div className="field">
              <label htmlFor="code">Result code</label>
              <input id="code" className="mono" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false} />
            </div>
            <button
              onClick={() => {
                try {
                  accept(parseResultCode(code));
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              Use this result
            </button>
          </details>
          <HewnOption
            record={record} suffix={suffix} network={draft.network}
            onLaunched={(launchedMint, pool) => {
              stop();
              onChange({ ...draft, launchedMint, bundle: { ...draft.bundle, mint: launchedMint, pool } });
            }}
          />
        </>
      )}
    </section>
  );
}
