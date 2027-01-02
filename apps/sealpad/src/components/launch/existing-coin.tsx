'use client';
import { isAddress, PUMP_SUPPLY, readCoin, TOKEN_DECIMALS, type LaunchRecord } from '@sealpad/core';
import { useState } from 'react';
import { siteRpc } from '@/lib/check-coin';
import { DEFAULT_NETWORK } from '@/lib/site';

/** What Solana says about a coin that exists, ready to be sealed. */
export type ExistingCoin = Omit<LaunchRecord, 'publicKey'> & { pool?: string };

/** Seal a coin that was launched on Hewn or anywhere else on pump.fun or Meteora. */
export function ExistingCoinOption({ creator, onFound }: { creator: string; onFound: (c: ExistingCoin) => void }) {
  const [address, setAddress] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function use() {
    setError(undefined);
    const mint = address.trim();
    if (!isAddress(mint)) return setError('That is not a Solana address.');
    setBusy(true);
    try {
      const read = await readCoin(siteRpc(DEFAULT_NETWORK), mint);
      if (read.kind === 'missing') return setError(`There is no coin at that address on Solana ${DEFAULT_NETWORK}.`);
      const { coin } = read;
      if (!coin.name || !coin.ticker || !coin.venue || !coin.creator || coin.decimals !== TOKEN_DECIMALS)
        return setError('Only coins launched on pump.fun or on Meteora’s bonding curve can be sealed.');
      if (coin.creator !== creator) return setError(`Solana names another creator wallet: ${coin.creator}.`);
      const unit = 10n ** BigInt(TOKEN_DECIMALS);
      onFound({
        name: coin.name, ticker: coin.ticker, venue: coin.venue, creator, mint,
        // Burned tokens may have left a fraction; a record states whole tokens and a maximum.
        supply: coin.venue === 'pump.fun' ? PUMP_SUPPLY : String((coin.supply + unit - 1n) / unit),
        pool: coin.venue === 'meteora' ? coin.curve?.address : undefined,
      });
    } catch {
      setError('Solana could not be read. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="section">
      <summary>Already launched it on Hewn or elsewhere? Seal it here</summary>
      <p>
        Works for your own pump.fun and Meteora coins, including those launched
        on <a href="https://www.hewnsol.fun" target="_blank" rel="noreferrer">Hewn</a>. Use the wallet that launched the coin.
      </p>
      <div className="field">
        <label htmlFor="existing">Contract address of your coin</label>
        <input id="existing" className="mono" value={address} onChange={(e) => { setAddress(e.target.value); setError(undefined); }} autoComplete="off" spellCheck={false} />
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
      <button disabled={busy} onClick={() => void use()}>{busy ? 'Reading Solana…' : 'Use this coin'}</button>
    </details>
  );
}
