'use client';
import { decodeBundle, httpRpc, isAddress, type CheckReport, type Network } from '@sealpad/core';
import { useRef, useState, type FormEvent } from 'react';
import { checkCoin, loadPublished } from '@/lib/check-coin';
import { sealLabel } from '@/lib/format';
import { DEFAULT_NETWORK } from '@/lib/site';
import { CheckList } from './check-list';
import { Status } from './status';

type Mode = 'address' | 'record';

export function VerifyView() {
  const [mode, setMode] = useState<Mode>('address');
  const [network, setNetwork] = useState<Network>(DEFAULT_NETWORK);
  const [address, setAddress] = useState('');
  const [text, setText] = useState('');
  const [rpcUrl, setRpcUrl] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ report: CheckReport; mint?: string; hasRecord: boolean; network: Network }>();
  const run = useRef(0);

  /** Any edit makes an earlier result stale, including one still on its way. */
  function edited() {
    run.current++;
    setResult(undefined);
    setError(undefined);
    setBusy(false);
  }

  function setRecord(value: string) {
    edited();
    setText(value);
    // Fill in where to look, without overwriting what the visitor typed.
    try {
      const b = decodeBundle(value);
      if (b.mint && !address) setAddress(b.mint);
      if (b.network) setNetwork(b.network);
    } catch {
      // Reported on submit.
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    edited();
    const id = run.current;
    const mint = address.trim() || undefined;
    const custom = rpcUrl.trim();
    try {
      if (mint && !isAddress(mint)) throw new Error('That is not a Solana address.');
      if (mode === 'address' && !mint) throw new Error('Enter a contract address.');
      if (custom && !/^https?:\/\//.test(custom)) throw new Error('The RPC address must start with https://.');
      const local = mode === 'record' ? { bundle: decodeBundle(text) } : undefined;
      setBusy(true);
      const loaded: Awaited<ReturnType<typeof loadPublished>> = local ?? (await loadPublished(network, mint!));
      const report = await checkCoin({
        network, mint, bundle: loaded.bundle, bundleMissing: loaded.missing,
        rpc: custom ? httpRpc(custom) : undefined,
      });
      if (id === run.current) setResult({ report, mint, network, hasRecord: Boolean(loaded.bundle ?? loaded.text) });
    } catch (err) {
      if (id === run.current) setError((err as Error).message);
    } finally {
      if (id === run.current) setBusy(false);
    }
  }

  return (
    <>
      <form onSubmit={submit} className="section" noValidate>
        <fieldset className="panel">
          <legend>What do you have?</legend>
          <label className="check-label">
            <input type="radio" name="mode" checked={mode === 'address'} onChange={() => { edited(); setMode('address'); }} />
            A contract address
          </label>
          <label className="check-label">
            <input type="radio" name="mode" checked={mode === 'record'} onChange={() => { edited(); setMode('record'); }} />
            A saved record
          </label>
        </fieldset>

        {mode === 'record' && (
          <>
            <div className="field">
              <label htmlFor="file">Record file</label>
              <input
                id="file" type="file" accept=".json,application/json"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (f.size > 100_000) { edited(); setError('This file is too large to be a Sealpad record.'); return; }
                  setRecord(await f.text());
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="record">Or paste the record</label>
              <textarea id="record" value={text} onChange={(e) => setRecord(e.target.value)} spellCheck={false} />
              <p className="hint">It is checked here and not uploaded.</p>
            </div>
          </>
        )}

        <div className="field">
          <label htmlFor="address">Contract address{mode === 'record' && ' (optional)'}</label>
          <input id="address" className="mono" value={address} onChange={(e) => { edited(); setAddress(e.target.value); }} autoComplete="off" spellCheck={false} />
          {mode === 'record' && <p className="hint">Without it, the Fingerprint and Solana steps stay not checked.</p>}
        </div>
        <div className="field">
          <label htmlFor="network">Network</label>
          <select id="network" value={network} onChange={(e) => { edited(); setNetwork(e.target.value as Network); }}>
            <option value="devnet">Solana devnet</option>
            <option value="mainnet">Solana mainnet</option>
          </select>
        </div>
        <details className="field">
          <summary>Use your own Solana RPC</summary>
          <label htmlFor="rpc">RPC address</label>
          <input id="rpc" value={rpcUrl} placeholder="https://" onChange={(e) => { edited(); setRpcUrl(e.target.value); }} autoComplete="off" spellCheck={false} />
          <p className="hint">By default Solana is read through this site. Use your own so that you do not have to trust it.</p>
        </details>
        {error && <p className="notice bad" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Checking…' : 'Check'}</button>
      </form>

      <section aria-live="polite">
        {result && (
          <>
            <h2><Status value={sealLabel(result.hasRecord ? result.report.seal : 'none', result.report.walletTie)} /></h2>
            {result.report.record && (
              <p>
                {result.report.record.name} ({result.report.record.ticker}), {BigInt(result.report.record.supply).toLocaleString('en-US')} tokens
                on {result.report.record.venue}, creator <span className="mono">{result.report.record.creator}</span>
              </p>
            )}
            <CheckList report={result.report} />
            <p className="hint">
              The address ending is only a short fingerprint. The full signature check is the real proof.
            </p>
          </>
        )}
      </section>
    </>
  );
}
