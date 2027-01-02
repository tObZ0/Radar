'use client';
import { isAddress } from '@sealpad/core';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { coinPath, DEFAULT_NETWORK } from '@/lib/site';

export function CoinLookup() {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [error, setError] = useState(false);
  return (
    <form
      className="lookup" noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const mint = value.trim();
        if (isAddress(mint)) router.push(coinPath(mint, DEFAULT_NETWORK));
        else setError(true);
      }}
    >
      <label htmlFor="lookup">Check a coin</label>
      <div>
        <input
          id="lookup" placeholder="Paste a contract address" value={value} autoComplete="off" spellCheck={false}
          onChange={(e) => { setValue(e.target.value); setError(false); }}
        />
        <button className="primary">Check</button>
      </div>
      {error && <p role="alert">That is not a Solana address.</p>}
    </form>
  );
}
