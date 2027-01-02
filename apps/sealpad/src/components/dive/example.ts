import { decodeBundle, decodeRecord, runChecks, TOKEN_DECIMALS, type Bundle, type ChainInput, type CheckReport } from '@sealpad/core';

/** Ways to fake the example coin, one for each check. */
export type Trick = 'record' | 'signature' | 'signer' | 'address' | 'solana';

export interface Example {
  good: Bundle;
  /** The same record, signed with a stranger's key. */
  forged: Bundle;
}

export async function loadExample(): Promise<Example> {
  const res = await fetch('/example.json');
  if (!res.ok) throw new Error();
  const j = await res.json();
  return { good: decodeBundle(JSON.stringify(j.good)), forged: decodeBundle(JSON.stringify(j.forged)) };
}

const COPY = 'So11111111111111111111111111111111111111112';

/** Runs the site's own checks. Only the coin, and what Solana says about it, are made up. */
export function checkExample({ good, forged }: Example, trick?: Trick, ticker?: string): CheckReport {
  const real = decodeRecord(good.record);
  const text = new TextDecoder().decode(good.record);
  const bytes = (s: string) => new TextEncoder().encode(s);
  const bundle =
    trick === 'record' ? { ...good, record: bytes(text.replace(',', ', ')) }
    : trick === 'signature' ? { ...good, record: bytes(text.replace(JSON.stringify(real.ticker), JSON.stringify(ticker))) }
    : trick === 'signer' ? forged
    : good;
  const mint = trick === 'address' ? COPY : real.mint;
  const supply = BigInt(real.supply) * 10n ** BigInt(TOKEN_DECIMALS) * (trick === 'solana' ? 2n : 1n);
  const shown = trick === 'signature' ? ticker! : real.ticker;
  const chain = {
    kind: 'found',
    coin: { mint, name: real.name, ticker: shown, creator: real.creator, venue: real.venue, decimals: TOKEN_DECIMALS, supply },
  } as ChainInput;
  return runChecks({ bundle, mint, chain });
}
