import { ed25519 } from '@noble/curves/ed25519.js';
import { sha512 } from '@noble/hashes/sha2.js';
import { fromBase58, toBase58 } from './bytes';

const L = ed25519.Point.Fn.ORDER;
const B = ed25519.Point.BASE;
const mod = (x: bigint) => ((x % L) + L) % L;

function le(bytes: Uint8Array): bigint {
  let n = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(bytes[i]!);
  return n;
}
function toLe32(n: bigint): Uint8Array {
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++, n >>= 8n) out[i] = Number(n & 0xffn);
  return out;
}

/**
 * The secret half of a mint address search. Searchers only ever see `point`
 * (= scalar·B), so a worker or another machine can search without being able to
 * sign for the mint.
 */
export interface SearchSecret {
  scalar: bigint;
  /** base58 of the public point handed to searchers. */
  point: string;
}

export function searchSecretFrom(scalar: bigint): SearchSecret {
  const s = mod(scalar);
  if (s === 0n) throw new Error('zero scalar');
  return { scalar: s, point: toBase58(B.multiply(s).toBytes()) };
}

export function newSearchSecret(): SearchSecret {
  return searchSecretFrom(le(crypto.getRandomValues(new Uint8Array(64))));
}

/** What a searcher reports: mint = ±(point + offset·B). */
export interface SearchResult {
  offset: Uint8Array;
  negate: boolean;
}

/** Result code printed by the `sealpad-grind` helper. */
export function parseResultCode(code: string): SearchResult {
  let b: Uint8Array;
  try {
    b = fromBase58(code.trim());
  } catch {
    throw new Error('That is not a search result code.');
  }
  if (b.length !== 33 || b[32]! > 1) throw new Error('That is not a search result code.');
  return { offset: b.slice(0, 32), negate: b[32] === 1 };
}

/**
 * Signs for the mint address. Ed25519 as in RFC 8032, except that the scalar is
 * used directly instead of being hashed from a 32-byte seed: an address found by
 * point addition has no seed. Signatures verify like any other.
 */
export class MintKey {
  private constructor(
    private readonly scalar: bigint,
    private readonly nonceKey: Uint8Array,
    readonly publicKey: Uint8Array,
  ) {}

  static fromScalar(scalar: bigint): MintKey {
    const s = mod(scalar);
    if (s === 0n) throw new Error('zero scalar');
    return new MintKey(
      s,
      crypto.getRandomValues(new Uint8Array(32)),
      B.multiply(s).toBytes(),
    );
  }

  /** Recomputes the address from the secret, so a wrong result cannot pass. */
  static fromSearch(secret: SearchSecret, result: SearchResult, suffix: string): MintKey {
    const sum = secret.scalar + le(result.offset);
    const key = MintKey.fromScalar(result.negate ? -sum : sum);
    if (!key.address.endsWith(suffix))
      throw new Error(`The search result does not end with ${suffix}. It may be for another seal.`);
    return key;
  }

  get address(): string {
    return toBase58(this.publicKey);
  }

  sign(message: Uint8Array): Uint8Array {
    const r = mod(le(sha512(concat(this.nonceKey, message))));
    const R = B.multiply(r).toBytes();
    const h = mod(le(sha512(concat(R, this.publicKey, message))));
    const sig = concat(R, toLe32(mod(r + h * this.scalar)));
    if (!ed25519.verify(sig, message, this.publicKey, { zip215: false }))
      throw new Error('mint signature self-check failed');
    return sig;
  }

  /** Secret. Needed to launch at this address; worthless after the launch. */
  exportScalar(): string {
    return this.scalar.toString(16);
  }
  static importScalar(hex: string): MintKey {
    return MintKey.fromScalar(BigInt(`0x${hex}`));
  }
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
