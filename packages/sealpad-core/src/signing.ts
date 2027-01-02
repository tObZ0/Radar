import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js';
import { slh_dsa_sha2_128s } from '@noble/post-quantum/slh-dsa.js';
import { concatBytes } from '@noble/hashes/utils.js';
import { fromHex, toBase64, toHex } from './bytes';

/**
 * Every seal has an ML-DSA-44 signature (FIPS 204, lattices). The creator can add
 * SLH-DSA-SHA2-128s (FIPS 205, hashes only) over the same bytes; then both must
 * hold, so a break of one scheme is not enough to forge that seal. Both use
 * "pure" mode with an empty context.
 *
 * Seeds, public keys and signatures are the ML-DSA part, then the SLH-DSA part if
 * there is one. Every part has a fixed length, so the length of the public key
 * says which schemes apply. See SPEC.md, section 2.
 */
const ML_DSA = { name: 'ML-DSA-44', impl: ml_dsa44, seed: 32, publicKey: 1312, signature: 2420 };
const SLH_DSA = { name: 'SLH-DSA-128s', impl: slh_dsa_sha2_128s, seed: 48, publicKey: 32, signature: 7856 };
type Scheme = typeof ML_DSA | typeof SLH_DSA;
const SUITES: Scheme[][] = [[ML_DSA], [ML_DSA, SLH_DSA]];

type Part = 'seed' | 'publicKey' | 'signature';
const total = (suite: Scheme[], part: Part) => suite.reduce((n, s) => n + s[part], 0);
const suiteFor = (bytes: Uint8Array, part: Part) => SUITES.find((s) => total(s, part) === bytes.length);

/** The bytes that belong to scheme `i`. */
function slice(bytes: Uint8Array, suite: Scheme[], part: Part, i: number): Uint8Array {
  const start = total(suite.slice(0, i), part);
  return bytes.subarray(start, start + suite[i]![part]);
}

export const isPublicKey = (publicKey: Uint8Array): boolean => Boolean(suiteFor(publicKey, 'publicKey'));

/** Names of the schemes a public key is for, such as "ML-DSA-44 + SLH-DSA-128s". */
export const algorithms = (publicKey: Uint8Array): string =>
  (suiteFor(publicKey, 'publicKey') ?? []).map((s) => s.name).join(' + ') || 'unknown';

export interface SigningKey {
  /** Random: the FIPS 204 seed, then the FIPS 205 SK.seed, SK.prf and PK.seed if used. Secret. */
  seed: Uint8Array;
  publicKey: Uint8Array;
}

export function keyFromSeed(seed: Uint8Array): SigningKey {
  const suite = suiteFor(seed, 'seed');
  if (!suite) throw new Error('The seed has the wrong length.');
  const keys = suite.map((s, i) => s.impl.keygen(slice(seed, suite, 'seed', i)));
  for (const k of keys) k.secretKey.fill(0);
  return { seed: seed.slice(), publicKey: concatBytes(...keys.map((k) => k.publicKey)) };
}

/** `second` adds the SLH-DSA key. */
export function generateKey(second: boolean): SigningKey {
  return keyFromSeed(crypto.getRandomValues(new Uint8Array(total(SUITES[second ? 1 : 0]!, 'seed'))));
}

/**
 * SLH-DSA takes about a second. Hedged signing (the default in both standards): a
 * second signature over the same bytes differs.
 */
export function sign(message: Uint8Array, key: SigningKey): Uint8Array {
  const suite = suiteFor(key.seed, 'seed');
  if (!suite) throw new Error('The seed has the wrong length.');
  return concatBytes(
    ...suite.map((s, i) => {
      const { secretKey } = s.impl.keygen(slice(key.seed, suite, 'seed', i));
      try {
        return s.impl.sign(message, secretKey);
      } finally {
        secretKey.fill(0);
      }
    }),
  );
}

/**
 * One result per scheme the public key calls for, or none if the lengths are
 * wrong. Never throws: malformed input is an invalid signature.
 */
export function verifyEach(
  signature: Uint8Array,
  message: Uint8Array,
  publicKey: Uint8Array,
): { name: string; valid: boolean }[] {
  const suite = suiteFor(publicKey, 'publicKey');
  if (!suite || signature.length !== total(suite, 'signature')) return [];
  return suite.map((s, i) => {
    let valid = false;
    try {
      valid = s.impl.verify(slice(signature, suite, 'signature', i), message, slice(publicKey, suite, 'publicKey', i));
    } catch {
      // Malformed.
    }
    return { name: s.name, valid };
  });
}

/** True only if every signature the public key calls for is valid. */
export function verify(signature: Uint8Array, message: Uint8Array, publicKey: Uint8Array): boolean {
  const results = verifyEach(signature, message, publicKey);
  return results.length > 0 && results.every((r) => r.valid);
}

const BACKUP_FORMAT = 'sealpad-key-backup-v3';

export function exportBackup(key: SigningKey): string {
  return JSON.stringify(
    {
      format: BACKUP_FORMAT,
      warning: 'SECRET. Anyone with this file can sign launch records as you.',
      algorithm: algorithms(key.publicKey),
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
