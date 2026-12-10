/**
 * Qseal — client-side hash-based seal.
 *
 * This is a Winternitz one-time signature (WOTS, w = 16) built only on SHA-256.
 * Hash-based signatures are the most conservative post-quantum family: their security
 * reduces to the preimage / second-preimage resistance of the hash function, which
 * Shor's algorithm does not break (Grover only gives a square-root speedup).
 *
 * SHRINCS, proposed for Bitcoin, combines a stateful one-time/few-time scheme (WOTS-based)
 * for the common case with a stateless SPHINCS+-style fallback. Qseal v1 implements the
 * WOTS core of that idea: each coin gets a fresh one-time keypair, the keypair signs a
 * commitment to the coin's metadata exactly once, and the secret is discarded.
 *
 * Layout (all values 32 bytes):
 *   secretSeed  — random; sk_i = H("qseal/sk" ‖ secretSeed ‖ i)
 *   pubSeed     — random, public; mixes every chain step to prevent multi-target attacks
 *   pk_i        — chain(sk_i, 0, W-1)              for i in 0..LEN-1 (67 chains)
 *   fingerprint — H("qseal/pk" ‖ pubSeed ‖ pk_0 ‖ … ‖ pk_66)
 *
 * Signing a 32-byte digest: split it into 64 base-16 digits, append a 3-digit checksum,
 * and reveal sig_i = chain(sk_i, 0, d_i). A verifier walks each sig_i the remaining
 * (W-1-d_i) steps, rebuilds the public key and compares fingerprints. The checksum stops
 * an attacker from walking chains forward to forge a different digest.
 *
 * This code is for sealing provenance. It is not a substitute for an audited library
 * where funds depend on the signature.
 */
import { sha256 } from "@noble/hashes/sha256";

export const N = 32; // hash output bytes
export const W = 16; // Winternitz parameter
export const LEN1 = 64; // 256 bits / log2(16)
export const LEN2 = 3; // checksum digits: max checksum 64*15 = 960 < 16^3
export const LEN = LEN1 + LEN2; // 67 chains
export const SCHEME = "qseal-wots-sha256-w16-v1" as const;

const enc = new TextEncoder();
const TAG_SK = enc.encode("qseal/sk");
const TAG_CHAIN = enc.encode("qseal/chain");
const TAG_PK = enc.encode("qseal/pk");
const TAG_MSG = enc.encode("qseal/msg");

// ---------- byte helpers ----------

export function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function toHex(b: Uint8Array): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export function fromHex(h: string): Uint8Array {
  if (h.length % 2 !== 0 || /[^0-9a-f]/i.test(h)) throw new Error("invalid hex");
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function u16(n: number): Uint8Array {
  return new Uint8Array([(n >> 8) & 0xff, n & 0xff]);
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i]! ^ b[i]!;
  return d === 0;
}

export function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  globalThis.crypto.getRandomValues(b);
  return b;
}

// ---------- WOTS primitives ----------

/** Apply `steps` hash iterations to x, starting at position `start` of chain `idx`. */
export function chain(x: Uint8Array, start: number, steps: number, idx: number, pubSeed: Uint8Array): Uint8Array {
  let v = x;
  for (let s = start; s < start + steps; s++) {
    v = sha256(concat(TAG_CHAIN, pubSeed, u16(idx), new Uint8Array([s]), v));
  }
  return v;
}

/** Digest → 64 base-16 digits followed by the 3-digit checksum. */
export function digestToDigits(digest: Uint8Array): number[] {
  if (digest.length !== N) throw new Error("digest must be 32 bytes");
  const d: number[] = [];
  for (const byte of digest) d.push(byte >> 4, byte & 0x0f);
  let csum = 0;
  for (const x of d) csum += W - 1 - x;
  d.push((csum >> 8) & 0xf, (csum >> 4) & 0xf, csum & 0xf);
  return d;
}

function fingerprintOf(pubSeed: Uint8Array, pk: Uint8Array[]): Uint8Array {
  return sha256(concat(TAG_PK, pubSeed, ...pk));
}

export interface SealKeypair {
  /** Secret seed. One-time use: wipe after signing. */
  secretSeed: Uint8Array;
  pubSeed: Uint8Array;
  /** The 67 public chain tips. */
  publicKey: Uint8Array[];
  /** 32-byte public key fingerprint — the value recorded on-chain. */
  fingerprint: Uint8Array;
}

export function deriveSecret(secretSeed: Uint8Array, i: number): Uint8Array {
  return sha256(concat(TAG_SK, secretSeed, u16(i)));
}

/** Generate a fresh keypair. Seeds may be injected for deterministic tests. */
export function generateKeypair(secretSeed = randomBytes(N), pubSeed = randomBytes(N)): SealKeypair {
  const publicKey: Uint8Array[] = [];
  for (let i = 0; i < LEN; i++) publicKey.push(chain(deriveSecret(secretSeed, i), 0, W - 1, i, pubSeed));
  return { secretSeed, pubSeed, publicKey, fingerprint: fingerprintOf(pubSeed, publicKey) };
}

/** Sign a 32-byte digest. Returns the 67 revealed chain values and the digits used. */
export function sign(kp: SealKeypair, digest: Uint8Array): { signature: Uint8Array[]; digits: number[] } {
  const digits = digestToDigits(digest);
  const signature = digits.map((d, i) => chain(deriveSecret(kp.secretSeed, i), 0, d, i, kp.pubSeed));
  return { signature, digits };
}

/** Rebuild the public key from a signature and compare its fingerprint. */
export function verify(fingerprint: Uint8Array, pubSeed: Uint8Array, digest: Uint8Array, signature: Uint8Array[]): boolean {
  if (signature.length !== LEN) return false;
  const digits = digestToDigits(digest);
  const pk = signature.map((s, i) => chain(s, digits[i]!, W - 1 - digits[i]!, i, pubSeed));
  return equalBytes(fingerprintOf(pubSeed, pk), fingerprint);
}

/** Overwrite secret material in place. */
export function wipe(kp: SealKeypair): void {
  kp.secretSeed.fill(0);
}

// ---------- coin commitment ----------

/** Everything the seal binds together. Changing any field invalidates the seal. */
export interface CoinCommitment {
  v: 1;
  name: string;
  symbol: string;
  description: string;
  imageSha256: string;
  pair: string;
  pairMint: string;
  creator: string;
  mint: string;
  sealedAt: string;
}

/** Deterministic JSON: keys sorted, no whitespace. */
export function canonicalJson(obj: object): string {
  const sorted = Object.keys(obj)
    .sort()
    .reduce<Record<string, unknown>>((acc, k) => {
      acc[k] = (obj as Record<string, unknown>)[k];
      return acc;
    }, {});
  return JSON.stringify(sorted);
}

export function commitmentDigest(c: CoinCommitment): Uint8Array {
  return sha256(concat(TAG_MSG, enc.encode(canonicalJson(c))));
}

// ---------- certificate (public, shareable) ----------

export interface SealCertificate {
  scheme: typeof SCHEME;
  fingerprint: string;
  pubSeed: string;
  commitment: CoinCommitment;
  digest: string;
  /** 67 × 32-byte chain values, hex, concatenated. */
  signature: string;
}

export interface SealResult {
  certificate: SealCertificate;
  /** Chain depths revealed by the signature; drives the visualisation. */
  digits: number[];
}

/** Assemble the public certificate from the pieces produced by keygen and signing. */
export function buildCertificate(
  kp: Pick<SealKeypair, "fingerprint" | "pubSeed">,
  commitment: CoinCommitment,
  digest: Uint8Array,
  signature: Uint8Array[],
): SealCertificate {
  return {
    scheme: SCHEME,
    fingerprint: toHex(kp.fingerprint),
    pubSeed: toHex(kp.pubSeed),
    commitment,
    digest: toHex(digest),
    signature: signature.map(toHex).join(""),
  };
}

/** Generate a keypair, sign the commitment once, wipe the secret, return the public certificate. */
export function sealCommitment(commitment: CoinCommitment, seeds?: { secretSeed: Uint8Array; pubSeed: Uint8Array }): SealResult {
  const kp = generateKeypair(seeds?.secretSeed, seeds?.pubSeed);
  const digest = commitmentDigest(commitment);
  const { signature, digits } = sign(kp, digest);
  wipe(kp);
  return { digits, certificate: buildCertificate(kp, commitment, digest, signature) };
}

/** Verify a certificate end to end: digest matches commitment, signature matches fingerprint. */
export function verifyCertificate(cert: SealCertificate): boolean {
  try {
    if (cert.scheme !== SCHEME) return false;
    const digest = commitmentDigest(cert.commitment);
    if (toHex(digest) !== cert.digest.toLowerCase()) return false;
    const raw = fromHex(cert.signature);
    if (raw.length !== LEN * N) return false;
    const sig: Uint8Array[] = [];
    for (let i = 0; i < LEN; i++) sig.push(raw.slice(i * N, (i + 1) * N));
    return verify(fromHex(cert.fingerprint), fromHex(cert.pubSeed), digest, sig);
  } catch {
    return false;
  }
}

/** Human-friendly short form: QS1-xxxx-xxxx-xxxx-xxxx. */
export function shortFingerprint(hex: string): string {
  return "QS1-" + (hex.slice(0, 16).match(/.{4}/g) ?? []).join("-").toUpperCase();
}

/** On-chain memo payload. Well under the 566-byte memo limit. */
export function memoFor(cert: SealCertificate): string {
  return `qseal:v1:fp=${cert.fingerprint}:digest=${cert.digest}:pair=${cert.commitment.pair}`;
}

export function sha256Hex(bytes: Uint8Array): string {
  return toHex(sha256(bytes));
}
