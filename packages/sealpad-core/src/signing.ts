import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js';
import { slh_dsa_sha2_128s } from '@noble/post-quantum/slh-dsa.js';
import { concatBytes } from '@noble/hashes/utils.js';
import { fromHex, toBase64, toHex } from './bytes';

/**
 * A seal is two signatures over the same bytes: ML-DSA-44 (FIPS 204, lattices) and
 * SLH-DSA-SHA2-128s (FIPS 205, hashes only). Both must hold, so a break of one
 * scheme is not enough to forge a seal. Both use "pure" mode with an empty context.
 *
 * Seeds, public keys and signatures are the ML-DSA part followed by the SLH-DSA
 * part. Every part has a fixed length. See SPEC.md, section 2.
 */
const SCHEMES = [
  { name: 'ML-DSA-44', impl: ml_dsa44, seed: 32, publicKey: 1312, signature: 2420 },
  { name: 'SLH-DSA-128s', impl: slh_dsa_sha2_128s, seed: 48, publicKey: 32, signature: 7856 },
] as const;
export const ALGORITHMS = SCHEMES.map((s) => s.name).join(' + ');

type Part = 'seed' | 'publicKey' | 'signature';
const total = (part: Part) => SCHEMES.reduce((n, s) => n + s[part], 0);
export const SEED_BYTES = total('seed');
export const PUBLIC_KEY_BYTES = total('publicKey');
export const SIGNATURE_BYTES = total('signature');

/** The bytes that belong to scheme `i`. */
function slice(bytes: Uint8Array, part: Part, i: number): Uint8Array {
  const start = SCHEMES.slice(0, i).reduce((n, s) => n + s[part], 0);
  return bytes.subarray(start, start + SCHEMES[i]![part]);
}

export interface SigningKey {
  /** 80 random bytes: the FIPS 204 seed, then the FIPS 205 SK.seed, SK.prf and PK.seed. Secret. */
  seed: Uint8Array;
  publicKey: Uint8Array;
}

export function keyFromSeed(seed: Uint8Array): SigningKey {
  if (seed.length !== SEED_BYTES) throw new Error(`seed must be ${SEED_BYTES} bytes`);
  const keys = SCHEMES.map((s, i) => s.impl.keygen(slice(seed, 'seed', i)));
  for (const k of keys) k.secretKey.fill(0);
  return { seed: seed.slice(), publicKey: concatBytes(...keys.map((k) => k.publicKey)) };
}

export function generateKey(): SigningKey {
  return keyFromSeed(crypto.getRandomValues(new Uint8Array(SEED_BYTES)));
}

/**
 * Takes about a second, nearly all of it SLH-DSA. Hedged signing (the default in both
 * standards): a second signature over the same bytes differs.
 */
export function sign(message: Uint8Array, key: SigningKey): Uint8Array {
  return concatBytes(
    ...SCHEMES.map((s, i) => {
      const { secretKey } = s.impl.keygen(slice(key.seed, 'seed', i));
      try {
        return s.impl.sign(message, secretKey);
      } finally {
        secretKey.fill(0);
      }
    }),
  );
}

/** One result per scheme. Never throws: malformed input is an invalid signature. */
export function verifyEach(
  signature: Uint8Array,
  message: Uint8Array,
  publicKey: Uint8Array,
): { name: string; valid: boolean }[] {
  const sized = signature.length === SIGNATURE_BYTES && publicKey.length === PUBLIC_KEY_BYTES;
  return SCHEMES.map((s, i) => {
    let valid = false;
    try {
      valid =
        sized && s.impl.verify(slice(signature, 'signature', i), message, slice(publicKey, 'publicKey', i));
    } catch {
      // Malformed.
    }
    return { name: s.name, valid };
  });
}

/** True only if both signatures are valid. */
export function verify(signature: Uint8Array, message: Uint8Array, publicKey: Uint8Array): boolean {
  return verifyEach(signature, message, publicKey).every((r) => r.valid);
}

const BACKUP_FORMAT = 'sealpad-key-backup-v2';

export function exportBackup(key: SigningKey): string {
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      warning: 'SECRET. Anyone with this file can sign launch records as you.',
      algorithm: ALGORITHMS,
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
