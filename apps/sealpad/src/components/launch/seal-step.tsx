'use client';
import {
  encodeRecord, exportBackup, generateKey, importBackup, newSearchSecret, PUBLIC_KEY_BYTES, PUMP_SUPPLY, recordErrors, sign,
  type LaunchRecord, type SigningKey, type Venue,
} from '@sealpad/core';
import { useState } from 'react';
import { download } from '@/lib/download';
import type { Draft } from '@/lib/draft';
import { METEORA_DEFAULTS } from '@/lib/meteora-defaults';
import { DEFAULT_NETWORK } from '@/lib/site';

export function SealStep({ creator, onSealed }: { creator: string; onSealed: (d: Draft) => void }) {
  const [name, setName] = useState('');
  const [ticker, setTicker] = useState('');
  const [venue, setVenue] = useState<Venue>('pump.fun');
  const [supply, setSupply] = useState(PUMP_SUPPLY);
  const [description, setDescription] = useState('');
  const [image, setImage] = useState('');
  const [key, setKey] = useState<SigningKey>();
  const [backedUp, setBackedUp] = useState(false);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<'key' | 'seal'>();

  const terms: Omit<LaunchRecord, 'publicKey'> = {
    name: name.trim().normalize('NFC'),
    ticker: ticker.trim().normalize('NFC'),
    supply: venue === 'pump.fun' ? PUMP_SUPPLY : supply.replace(/[,\s]/g, ''),
    creator,
    venue,
  };
  const errors = recordErrors({ ...terms, publicKey: new Uint8Array(PUBLIC_KEY_BYTES) });
  const imageError =
    image.trim() && !(URL.canParse(image.trim()) && new URL(image.trim()).protocol === 'https:')
      ? 'The image must be an https link.'
      : undefined;
  const ready = !Object.keys(errors).length && !imageError;

  async function importKey(file: File | undefined) {
    if (!file) return;
    setError(undefined);
    try {
      setKey(importBackup(await file.text()));
      setBackedUp(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  /** Making a key and signing block the page for about a second, so show that first. */
  async function slowly(what: 'key' | 'seal', work: () => void) {
    setBusy(what);
    await new Promise((r) => setTimeout(r, 50));
    try {
      work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }

  function seal() {
    setTouched(true);
    setError(undefined);
    if (!ready || !key) return;
    void slowly('seal', () => {
      const record = encodeRecord({ ...terms, publicKey: key.publicKey });
      onSealed({
        bundle: { record, signature: sign(record, key), publicKey: key.publicKey, network: DEFAULT_NETWORK },
        network: DEFAULT_NETWORK,
        searchSecret: newSearchSecret().scalar.toString(16),
        description: description.trim(),
        image: image.trim(),
      });
    });
  }

  const showError = (m?: string) => touched && m && <p className="field-error" role="alert">{m}</p>;

  return (
    <>
      <section className="section">
        <h2>2. Launch terms</h2>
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
            <option value="pump.fun">pump.fun</option>
            <option value="meteora">Meteora</option>
          </select>
          {venue === 'meteora' && (
            <p className="hint">
              A bonding curve from a {METEORA_DEFAULTS.startMarketCapSol} SOL to a {METEORA_DEFAULTS.endMarketCapSol} SOL
              market cap, with a {METEORA_DEFAULTS.tradingFeeBps / 100}% trading fee. Liquidity is locked for good when the curve completes.
            </p>
          )}
        </div>
        <div className="field">
          <label htmlFor="supply">Supply</label>
          <input
            id="supply" inputMode="numeric" value={venue === 'pump.fun' ? '1,000,000,000' : supply}
            disabled={venue === 'pump.fun'} onChange={(e) => setSupply(e.target.value)}
          />
          {venue === 'pump.fun' && <p className="hint">pump.fun always mints this amount.</p>}
          {showError(errors.supply)}
        </div>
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
      </section>

      <section className="section">
        <h2>3. Signing key</h2>
        <p>
          Your browser makes a post-quantum key pair for each of two signature schemes, ML-DSA-44 and
          SLH-DSA-128s. The private keys are never sent anywhere and are gone when you close this page, so keep a backup if you want to sign again with the same keys.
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
          <div className="row">
            <button
              className="primary" disabled={Boolean(busy)}
              onClick={() => { setError(undefined); void slowly('key', () => { setKey(generateKey()); setBackedUp(false); }); }}
            >
              {busy === 'key' ? 'Creating…' : 'Create a key'}
            </button>
            <label className="button">
              Use a backup
              <input type="file" accept=".json,application/json" hidden onChange={(e) => void importKey(e.target.files?.[0])} />
            </label>
          </div>
        )}
      </section>

      <section className="section">
        <h2>4. Seal</h2>
        <p>Your browser signs the terms above with both schemes. This takes a few seconds on a slow device. Nothing is sent to Solana yet.</p>
        {key && !backedUp && <p className="notice">You have not downloaded a backup of this key.</p>}
        {error && <p className="notice bad" role="alert">{error}</p>}
        <p>
          <button className="primary" disabled={!key || Boolean(busy)} onClick={seal}>
            {busy === 'seal' ? 'Signing…' : 'Sign the launch terms'}
          </button>
        </p>
      </section>
    </>
  );
}
