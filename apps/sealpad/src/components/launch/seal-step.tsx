'use client';
import {
  encodeRecord, exportBackup, generateKey, importBackup, newMintKey, PUMP_SUPPLY, recordErrors, sign, utf8,
  verifyWalletStatement, walletStatement, type LaunchRecord, type SigningKey, type Venue,
} from '@sealpad/core';
import { useState } from 'react';
import { download } from '@/lib/download';
import type { Draft } from '@/lib/draft';
import { FEE_SPLIT, METEORA_DEFAULTS } from '@/lib/meteora-defaults';
import { DEFAULT_NETWORK } from '@/lib/site';
import { ExistingCoinOption, type ExistingCoin } from './existing-coin';
import { useWallet } from './wallet';

export function SealStep({ creator, onSealed }: { creator: string; onSealed: (d: Draft) => void }) {
  const { signMessage } = useWallet();
  const [name, setName] = useState('');
  const [ticker, setTicker] = useState('');
  const [venue, setVenue] = useState<Venue>('meteora');
  const [description, setDescription] = useState('');
  const [image, setImage] = useState('');
  const [existing, setExisting] = useState<ExistingCoin>();
  const [second, setSecond] = useState(true);
  const [key, setKey] = useState<SigningKey>();
  const [backedUp, setBackedUp] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [mintKey] = useState(newMintKey);

  const terms: Omit<LaunchRecord, 'publicKey'> = existing
    ? { name: existing.name, ticker: existing.ticker, supply: existing.supply, creator, mint: existing.mint, venue: existing.venue }
    : {
        name: name.trim().normalize('NFC'),
        ticker: ticker.trim().normalize('NFC'),
        supply: PUMP_SUPPLY,
        creator,
        mint: mintKey.address,
        venue,
      };
  // The key is made below and always fits, so it is not checked here.
  const { publicKey: _, ...errors } = recordErrors({ ...terms, publicKey: new Uint8Array() });
  const imageError =
    image.trim() && !(URL.canParse(image.trim()) && new URL(image.trim()).protocol === 'https:')
      ? 'The image must be an https link.'
      : undefined;
  const ready = !Object.keys(errors).length && !imageError;

  /** Making a key and signing block the page for about a second, so show that first. */
  async function during(what: string, work: () => void | Promise<void>) {
    setError(undefined);
    setBusy(what);
    await new Promise((r) => setTimeout(r, 50));
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  async function importKey(file: File | undefined) {
    if (!file) return;
    await during('Reading the backup…', async () => {
      setKey(importBackup(await file.text()));
      setBackedUp(true);
    });
  }

  async function seal() {
    setTouched(true);
    setError(undefined);
    if (!ready || !key) return;
    await during('Signing…', async () => {
      if (!signMessage) throw new Error('This wallet cannot sign messages, and a seal needs that. Use another wallet.');
      const record: LaunchRecord = { ...terms, publicKey: key.publicKey };
      const bytes = encodeRecord(record);
      const signature = sign(bytes, key);
      setBusy('Approve the message in your wallet…');
      const walletSignature = await signMessage(utf8(walletStatement(record)));
      if (!verifyWalletStatement(walletSignature, record))
        throw new Error('The wallet returned a signature that does not verify. Use another wallet.');
      onSealed({
        bundle: {
          record: bytes, signature, publicKey: key.publicKey, walletSignature,
          mint: record.mint, pool: existing?.pool, network: DEFAULT_NETWORK,
        },
        network: DEFAULT_NETWORK,
        mintSecret: existing ? undefined : mintKey.secret,
        launched: Boolean(existing),
        description: description.trim(),
        image: image.trim(),
      });
    });
  }

  const showError = (m?: string) => touched && m && <p className="field-error" role="alert">{m}</p>;

  return (
    <>
      <section className="section step">
        <h2>2. Launch terms</h2>
        {existing ? (
          <>
            <p>
              Sealing <strong>{existing.name}</strong> ({existing.ticker}) on {existing.venue}, as it is on Solana now.
            </p>
            <p className="mono">{existing.mint}</p>
            {Object.values(errors).map((m) => <p key={m} className="field-error" role="alert">{m}</p>)}
            <button onClick={() => setExisting(undefined)}>Launch a new coin instead</button>
          </>
        ) : (
          <>
            <p className="hint">These are signed and cannot be changed afterwards.</p>
            <div className="field">
              <label htmlFor="name">Coin name</label>
              <input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
              {showError(errors.name)}
            </div>
            <div className="field">
              <label htmlFor="ticker">Ticker</label>
              <input id="ticker" value={ticker} onChange={(e) => setTicker(e.target.value)} autoComplete="off" />
              {showError(errors.ticker)}
            </div>
            <div className="field">
              <label htmlFor="venue">Trade venue</label>
              <select id="venue" value={venue} onChange={(e) => setVenue(e.target.value as Venue)}>
                <option value="meteora">Meteora</option>
                <option value="pump.fun">pump.fun</option>
              </select>
              <p className="hint">
                {venue === 'meteora' ? (
                  <>
                    Every trade costs {FEE_SPLIT.total}%: {FEE_SPLIT.creator}% goes to you
                    {FEE_SPLIT.sealpad > 0 && <>, {FEE_SPLIT.sealpad}% to Sealpad</>} and {FEE_SPLIT.meteora}% to Meteora. The launch
                    curve is full at about {METEORA_DEFAULTS.curveFullAtSol} SOL. The coin then moves to a permanent pool whose
                    liquidity nobody can withdraw.
                  </>
                ) : 'pump.fun sets the curve and the fees. Sealpad takes nothing.'}
              </p>
            </div>
            <p>Supply: 1,000,000,000. Nobody can make more.</p>
            <details>
              <summary>Description and image (optional, not part of the seal)</summary>
              <div className="field">
                <label htmlFor="description">Description</label>
                <input id="description" maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="image">Image link</label>
                <input id="image" placeholder="https://" maxLength={300} value={image} onChange={(e) => setImage(e.target.value)} />
                {showError(imageError)}
              </div>
            </details>
            <ExistingCoinOption creator={creator} onFound={setExisting} />
          </>
        )}
      </section>

      <section className="section step">
        <h2>3. Signing key</h2>
        <p>
          Your browser makes a post-quantum key, ML-DSA-44. The private key is never sent anywhere and is gone when
          you close this page, so keep a backup if you want to sign again with the same key.
        </p>
        {key ? (
          <>
            <p>Key ready.{backedUp && ' Backup saved.'}</p>
            <div className="row">
              <button onClick={() => { download('sealpad-private-key-backup.json', exportBackup(key)); setBackedUp(true); }}>
                Download private key backup
              </button>
              <button onClick={() => { setKey(undefined); setBackedUp(false); }}>Use a different key</button>
            </div>
            <p className="hint">Keep the backup secret. Anyone who has it can sign as you.</p>
          </>
        ) : (
          <>
            <label className="check-label section">
              <input type="checkbox" checked={second} onChange={(e) => setSecond(e.target.checked)} />
              <span>
                Add a second signature, SLH-DSA-128s. It uses different mathematics, so the seal still holds if one of
                the two is ever broken. Signing takes a few seconds more on a slow device.
              </span>
            </label>
            <div className="row">
              <button
                className="primary" disabled={Boolean(busy)}
                onClick={() => void during('Creating…', () => { setKey(generateKey(second)); setBackedUp(false); })}
              >
                {busy ?? 'Create a key'}
              </button>
              <label className="button">
                Use a backup
                <input type="file" accept=".json,application/json" hidden onChange={(e) => void importKey(e.target.files?.[0])} />
              </label>
            </div>
          </>
        )}
      </section>

      <section className="section step">
        <h2>4. Seal</h2>
        <p>
          Your browser signs the terms with the key. Then your wallet signs a short message that vouches for the key and
          names the coin. That message is free and moves nothing.
        </p>
        {key && !backedUp && <p className="notice">You have not downloaded a backup of this key.</p>}
        {error && <p className="notice bad" role="alert">{error}</p>}
        <p>
          <button className="primary" disabled={!key || Boolean(busy)} onClick={() => void seal()}>
            {(key && busy) || 'Sign the launch terms'}
          </button>
        </p>
      </section>
    </>
  );
}
