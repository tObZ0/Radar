'use client';
import { decodeRecord, encodeBundle, mintKeyFrom, readCoin } from '@sealpad/core';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { siteRpc } from '@/lib/check-coin';
import { download } from '@/lib/download';
import { saveDraft, type Draft } from '@/lib/draft';
import { coinPath } from '@/lib/site';
import { useWallet } from './wallet';

export function PublishStep({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  const { address, signTransaction } = useWallet();
  const router = useRouter();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const record = useMemo(() => decodeRecord(draft.bundle.record), [draft.bundle]);
  const { mint } = record;
  const needsWallet = !draft.launched && address !== record.creator;

  async function publish(d: Draft) {
    setBusy('Publishing the record…');
    const body = encodeBundle(d.bundle);
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(`/api/records/${d.network}/${mint}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body,
      }).catch(() => undefined);
      if (res?.ok) break;
      const message = (await res?.json().catch(() => undefined))?.error ?? 'The site could not be reached.';
      // A node that is a moment behind may not see the new coin yet.
      if (attempt >= 5 || (res && res.status !== 503 && res.status !== 422))
        throw new Error(`The coin is launched, but its record is not published: ${message}`);
      await new Promise((r) => setTimeout(r, 2000));
    }
    saveDraft(undefined);
    router.push(coinPath(mint, d.network));
  }

  async function launch() {
    setError(undefined);
    try {
      if (draft.launched) return await publish(draft);
      if (!draft.mintSecret) throw new Error('The address key is missing. Start over.');
      setBusy('Preparing the launch…');
      // An earlier attempt may have landed after the page lost track of it.
      if ((await readCoin(siteRpc(draft.network), mint)).kind === 'found') {
        const d = { ...draft, launched: true };
        onChange(d);
        return await publish(d);
      }
      if (!signTransaction) throw new Error('This wallet cannot sign transactions.');
      const meta = await fetch('/api/metadata', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          bundle: JSON.parse(encodeBundle(draft.bundle)),
          description: draft.description,
          image: draft.image,
        }),
      });
      const { uri, error: metaError } = await meta.json();
      if (!meta.ok) throw new Error(metaError);

      const { connectTo, prepareLaunch, sendAndConfirm, simulate } = await import('@/lib/launch');
      const connection = connectTo(`${window.location.origin}/api/rpc/${draft.network}`);
      const prepared = await prepareLaunch(connection, record, mintKeyFrom(draft.mintSecret), uri);
      await simulate(connection, prepared.transaction);
      setBusy('Approve the launch in your wallet…');
      const signed = prepared.cosign(await signTransaction(prepared.transaction));
      setBusy('Waiting for Solana to confirm…');
      await sendAndConfirm(connection, signed, prepared.lastValidBlockHeight);
      const done: Draft = { ...draft, launched: true, bundle: { ...draft.bundle, pool: prepared.pool } };
      onChange(done);
      await publish(done);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <section className="section step">
      <h2>5. {draft.launched ? 'Publish' : 'Launch'}</h2>
      <p>
        {record.name} ({record.ticker}) is sealed. Its contract address{' '}
        {draft.launched ? 'is' : 'will be'} <strong className="mono" data-testid="mint">{mint}</strong>.
      </p>
      <details className="section">
        <summary>Show the signed record</summary>
        <pre>{new TextDecoder().decode(draft.bundle.record)}</pre>
      </details>
      {draft.launched ? (
        <p>The coin is live. Publish its record so that others can check it.</p>
      ) : (
        <p>
          Your wallet will ask you to approve one transaction that creates {record.ticker} on {record.venue},
          Solana {draft.network}. It pays Solana’s account and network fees. Sealpad adds no launch fee.
        </p>
      )}
      {needsWallet && (
        <p className="notice">Connect the creator wallet named in the record: <span className="mono">{record.creator}</span></p>
      )}
      {error && <p className="notice bad" role="alert">{error}</p>}
      <div className="row">
        <button className="primary" disabled={Boolean(busy) || needsWallet} onClick={() => void launch()}>
          {busy ?? (draft.launched ? 'Publish the record' : 'Launch the coin')}
        </button>
        <button onClick={() => download(`${mint}.sealpad.json`, encodeBundle(draft.bundle))}>Download record</button>
      </div>
    </section>
  );
}
