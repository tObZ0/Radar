import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js';
import { fromHex, toBase64, toHex } from './bytes';

/** FIPS 204 ML-DSA-44, "pure" mode, empty context string. */
export const PUBLIC_KEY_BYTES = 1312;
export const SIGNATURE_BYTES = 2420;
export const SEED_BYTES = 32;

export interface SigningKey {
  /** The 32-byte FIPS 204 seed. Everything else is derived from it. Secret. */
  seed: Uint8Array;
  publicKey: Uint8Array;
}

export function keyFromSeed(seed: Uint8Array): SigningKey {
  if (seed.length !== SEED_BYTES) throw new Error(`seed must be ${SEED_BYTES} bytes`);
  return { seed: seed.slice(), publicKey: ml_dsa44.keygen(seed).publicKey };
}

export function generateKey(): SigningKey {
  return keyFromSeed(crypto.getRandomValues(new Uint8Array(SEED_BYTES)));
}

/** Hedged signing (the FIPS 204 default): a second signature over the same bytes differs. */
export function sign(message: Uint8Array, key: SigningKey): Uint8Array {
  const { secretKey } = ml_dsa44.keygen(key.seed);
  try {
    return ml_dsa44.sign(message, secretKey);
  } finally {
    secretKey.fill(0);
  }
}

/** Never throws: malformed input is an invalid signature. */
export function verify(signature: Uint8Array, message: Uint8Array, publicKey: Uint8Array): boolean {
  if (signature.length !== SIGNATURE_BYTES || publicKey.length !== PUBLIC_KEY_BYTES) return false;
  try {
    return ml_dsa44.verify(signature, message, publicKey);
  } catch {
    return false;
  }
}

const BACKUP_FORMAT = 'sealpad-key-backup-v1';

export function exportBackup(key: SigningKey): string {
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      warning: 'SECRET. Anyone with this file can sign launch records as you.',
      algorithm: 'ML-DSA-44',
      seed: toHex(key.seed),
      publicKey: toBase64(key.publicKey),
    },
    null,
    2,
  );
}

export function importBackup(text: string): SigningKey {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This is not a Sealpad key backup.');
  }
  if (data?.format !== BACKUP_FORMAT || typeof data.seed !== 'string')
    throw new Error('This is not a Sealpad key backup.');
  let key: SigningKey;
  try {
    key = keyFromSeed(fromHex(data.seed));
  } catch {
    throw new Error('The backup is damaged: its seed is not valid.');
  }
  if (toBase64(key.publicKey) !== data.publicKey)
    throw new Error('The backup is damaged: its seed and public key do not match.');
  return key;
}

