import { ed25519 } from '@noble/curves/ed25519.js';
import {
  encodeRecord, fingerprint, fromBase58, generateKey, sign, toBase58, utf8, walletStatement,
  type Bundle, type ChainCoin, type LaunchRecord,
} from '../src';

export const wallet = ed25519.keygen();
export const creator = toBase58(wallet.publicKey);
export const key = generateKey();

export const record: LaunchRecord = {
  name: 'Test Coin',
  ticker: 'TEST',
  supply: '1000000000',
  creator,
  publicKey: key.publicKey,
  venue: 'pump.fun',
};

export function sealed(r: LaunchRecord = record): Bundle {
  const bytes = encodeRecord(r);
  const bundle: Bundle = { record: bytes, signature: sign(bytes, key), publicKey: key.publicKey };
  return { ...bundle, walletSignature: tie(mintFor(bundle)) };
}
export const tie = (mint: string) =>
  ed25519.sign(utf8(walletStatement(creator, key.publicKey, mint)), wallet.secretKey);

/** An address with the right ending. Nobody needs its key in these tests. */
export function addressEnding(suffix: string): string {
  for (let i = 1; i < 250; i++) {
    const base = toBase58(new Uint8Array(32).fill(i));
    const s = base.slice(0, -suffix.length) + suffix;
    if (fromBase58(s).length === 32) return s;
  }
  throw new Error('unreachable');
}
export const mintFor = (b: Bundle) => addressEnding(fingerprint(b.signature));

export const coinFor = (mint: string, r: LaunchRecord = record): ChainCoin => ({
  mint,
  supply: BigInt(r.supply) * 1_000_000n,
  decimals: 6,
  isToken2022: true,
  extensions: [],
  name: r.name,
  ticker: r.ticker,
  creator: r.creator,
  venue: r.venue,
});
