'use client';
import { isAddress, PUMP_SUPPLY, readCoin, type LaunchRecord, type Network } from '@sealpad/core';
import { useState } from 'react';
import { siteRpc } from '@/lib/check-coin';

/**
 * Seal here, search and launch on Hewn, publish here. Uses only Hewn's public
 * site: nothing is sent to it, and the coin is checked on Solana afterwards.
 */
export function HewnOption({ record, suffix, network, onLaunched }: {
  record: LaunchRecord;
  suffix: string;
  network: Network;
  onLaunched: (mint: string, pool?: string) => void;
}) {
  const [address, setAddress] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const hewnVenue = record.venue === 'meteora' ? 'Meteora' : 'pump.fun';

  async function use() {
    setError(undefined);
    const mint = address.trim();
    if (!isAddress(mint)) return setError('That is not a Solana address.');
    if (!mint.endsWith(suffix)) return setError(`That address does not end with ${suffix}, in exactly that case.`);
    setBusy(true);
    try {
      const read = await readCoin(siteRpc(network), mint);
      if (read.kind === 'missing') setError(`There is no coin at that address on Solana ${network} yet.`);
      else onLaunched(mint, read.coin.venue === 'meteora' ? read.coin.curve?.address : undefined);
    } catch {
      setError('Solana could not be read. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="section">
      <summary>Launch on Hewn instead</summary>
      {network !== 'mainnet' ? (
        <p>Hewn’s coins are on Solana mainnet, and this site is set to {network}.</p>
      ) : record.supply !== PUMP_SUPPLY ? (
        <p>Hewn launches coins with a supply of 1,000,000,000. Your sealed supply is different.</p>
      ) : (
        <>
          <ol>
            <li>
              Open <a href="https://www.hewnsol.fun/search" target="_blank" rel="noreferrer">Hewn’s address search</a>, choose End and
              Match case, and search for <strong className="mono">{suffix}</strong>.
            </li>
            <li>
              Launch there on {hewnVenue} with the same wallet, the name <strong>{record.name}</strong> and the
              ticker <strong>{record.ticker}</strong>, exactly as sealed.
            </li>
            <li>Come back and enter the contract address.</li>
          </ol>
          <div className="field">
            <label htmlFor="hewn-address">Contract address from Hewn</label>
            <input id="hewn-address" className="mono" value={address} onChange={(e) => { setAddress(e.target.value); setError(undefined); }} autoComplete="off" spellCheck={false} />
            {error && <p className="field-error" role="alert">{error}</p>}
          </div>
          <button disabled={busy} onClick={() => void use()}>{busy ? 'Checking…' : 'Use this address'}</button>
        </>
      )}
    </details>
  );
}
