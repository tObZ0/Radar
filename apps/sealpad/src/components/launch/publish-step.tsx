'use client';
import {
  decodeRecord, encodeBundle, MintKey, readCoin, utf8, verifyWalletStatement, walletStatement,
} from '@sealpad/core';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { siteRpc } from '@/lib/check-coin';
import { download } from '@/lib/download';
import { saveDraft, type Draft } from '@/lib/draft';
import { coinPath } from '@/lib/site';
import { useWallet } from './wallet';

export function PublishStep({ draft: saved, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  const { address, signMessage, signTransaction } = useWallet();
  const router = useRouter();
  const [busy, setBusy] = useState<string>();
  const [tie, setTie] = useState(true);
  const [error, setError] = useState<string>();
  const record = useMemo(() => decodeRecord(saved.bundle.record), [saved.bundle]);
  const mintKey = useMemo(
    () => (saved.mintSecret ? MintKey.importScalar(saved.mintSecret) : undefined),
    [saved.mintSecret],
  );
  const mint = (saved.launchedMint ?? mintKey?.address)!;
  const launched = Boolean(saved.launchedMint);
  const needsTie = tie && !saved.bundle.walletSignature;
  const rightWallet = address === record.creator;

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

  async function tieWallet(d: Draft): Promise<Draft> {
    if (!needsTie) return d;
    if (!signMessage)
      throw new Error('This wallet cannot sign messages. Untick the wallet statement or use another wallet.');
    setBusy('Sign the statement in your wallet…');
    const key = d.bundle.publicKey;
    const walletSignature = await signMessage(utf8(walletStatement(record.creator, key, mint)));
    if (!verifyWalletStatement(walletSignature, record.creator, key, mint))
      throw new Error('The wallet returned a signature that does not verify. Untick the wallet statement or use another wallet.');
    const tied = { ...d, bundle: { ...d.bundle, walletSignature } };
    onChange(tied);
    return tied;
  }

  async function launch() {
    setError(undefined);
    try {
      const draft = await tieWallet(saved);
      if (launched) return await publish(draft);
      if (!mintKey) throw new Error('The address key is missing. Start over.');
      setBusy('Preparing the launch…');
      // An earlier attempt may have landed after the page lost track of it.
      if ((await readCoin(siteRpc(draft.network), mint)).kind === 'found') {
        const d = { ...draft, launchedMint: mint };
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
      const prepared = await prepareLaunch(connection, record, mintKey, uri);
      await simulate(connection, prepared.transaction);
      setBusy('Approve the launch in your wallet…');
      const signed = prepared.cosign(await signTransaction(prepared.transaction));
      setBusy('Waiting for Solana to confirm…');
      await sendAndConfirm(connection, signed, prepared.lastValidBlockHeight);
      const done: Draft = {
        ...draft,
        launchedMint: mint,
        bundle: { ...draft.bundle, mint, pool: prepared.pool },
      };
      onChange(done);
      await publish(done);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <section className="section">
      <h2>6. Launch and publish</h2>
      {launched ? (
        <p>The coin is live at <span className="mono">{mint}</span>. Publish its record so that others can check it.</p>
      ) : (
        <p>
          Your wallet will ask you to approve one transaction that creates {record.ticker} on {record.venue},
          Solana {saved.network}. It pays Solana’s account and network fees. Sealpad adds no fee.
        </p>
      )}
      {!saved.bundle.walletSignature && (
        <label className="check-label section">
          <input type="checkbox" checked={tie} onChange={(e) => setTie(e.target.checked)} />
          <span>
            Tie the seal to my wallet. Your wallet also signs a short statement naming your signing key and this
            address. Without it, anyone could name your wallet as the creator, or reuse your record for a copy.
          </span>
        </label>
      )}
      {!rightWallet && (!launched || needsTie) && (
        <p className="notice">Connect the creator wallet named in the record: <span className="mono">{record.creator}</span></p>
      )}
      {error && <p className="notice bad" role="alert">{error}</p>}
      <div className="row">
        <button className="primary" disabled={Boolean(busy) || (!rightWallet && (!launched || needsTie))} onClick={() => void launch()}>
          {busy ?? (launched ? 'Publish the record' : 'Launch the coin')}
        </button>
        <button onClick={() => download(`${mint}.sealpad.json`, encodeBundle({ ...saved.bundle, mint }))}>Download record</button>
      </div>
    </section>
  );
}
