import { ed25519 } from '@noble/curves/ed25519.js';
import { fromHex, toBase58, toHex } from './bytes';

/**
 * The key of a coin's address. It signs the launch once and is worthless after
 * that. Made before sealing, so the record can name the address.
 */
export interface MintKey {
  /** 32-byte Ed25519 seed, hex. Secret until the launch. */
  secret: string;
  address: string;
}

export function mintKeyFrom(secret: string): MintKey {
  return { secret, address: toBase58(ed25519.getPublicKey(fromHex(secret))) };
}

export const newMintKey = (): MintKey =>
  mintKeyFrom(toHex(crypto.getRandomValues(new Uint8Array(32))));
