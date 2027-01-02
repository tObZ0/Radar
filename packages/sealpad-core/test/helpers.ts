import { ed25519 } from '@noble/curves/ed25519.js';
import {
  encodeRecord, generateKey, newMintKey, sign, toBase58, utf8, walletStatement,
  type Bundle, type ChainCoin, type LaunchRecord, type SigningKey,
} from '../src';

export const wallet = ed25519.keygen();
export const creator = toBase58(wallet.publicKey);
export const key = generateKey(true);
export const mint = newMintKey().address;

export const record: LaunchRecord = {
  name: 'Test Coin',
  ticker: 'TEST',
  supply: '1000000000',
  creator,
  mint,
  publicKey: key.publicKey,
  venue: 'pump.fun',
};

export const tie = (r: LaunchRecord) => ed25519.sign(utf8(walletStatement(r)), wallet.secretKey);

export function sealed(r: LaunchRecord = record, by: SigningKey = key): Bundle {
  const bytes = encodeRecord(r);
  return { record: bytes, signature: sign(bytes, by), publicKey: by.publicKey, walletSignature: tie(r) };
}

export const coinFor = (at: string, r: LaunchRecord = record): ChainCoin => ({
  mint: at,
  supply: BigInt(r.supply) * 1_000_000n,
  decimals: 6,
  isToken2022: true,
  extensions: [],
  name: r.name,
  ticker: r.ticker,
  creator: r.creator,
  venue: r.venue,
});
