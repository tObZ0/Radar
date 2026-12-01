/**
 * @darkpool/crypto: thin, tested wrappers over audited implementations.
 *
 *  - HPKE (RFC 9180) base mode, DHKEM(X25519, HKDF-SHA256) / HKDF-SHA256 / ChaCha20-Poly1305,
 *    via @hpke/core (+ @hpke/dhkem-x25519, @hpke/chacha20poly1305).
 *  - HKDF-SHA256 and SHA-256 via @noble/hashes.
 *  - AES-256-GCM via WebCrypto (browser + Node 22).
 *
 * No primitive is implemented here. This module only fixes parameters, domain separation
 * ("info" strings), fixed-size padding and encodings.
 */
import { CipherSuite, HkdfSha256 } from "@hpke/core";
import { DhkemX25519HkdfSha256 } from "@hpke/dhkem-x25519";
import { Chacha20Poly1305 } from "@hpke/chacha20poly1305";
import { hkdf } from "@noble/hashes/hkdf";
import { sha256 } from "@noble/hashes/sha2";

export const suite = new CipherSuite({
  kem: new DhkemX25519HkdfSha256(),
  kdf: new HkdfSha256(),
  aead: new Chacha20Poly1305(),
});

const te = new TextEncoder();
const td = new TextDecoder();

// ───────────────────────── encodings ─────────────────────────

export function toHex(b: Uint8Array): `0x${string}` {
  return `0x${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}`;
}

export function fromHex(h: string): Uint8Array {
  const s = h.startsWith("0x") ? h.slice(2) : h;
  if (s.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(s)) throw new Error("invalid hex");
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function toB64(b: Uint8Array): string {
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
}

export function fromB64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomBytes(n: number): Uint8Array {
  const b = new Uint8Array(n);
  globalThis.crypto.getRandomValues(b);
  return b;
}

// ───────────────────────── fixed-size padding ─────────────────────────

/** Envelope plaintext sizes. Every order envelope is exactly ORDER_PAD bytes before encryption. */
export const ORDER_PAD = 2048;
export const STATUS_PAD = 1024;

/** [u16 big-endian length | data | zero padding] to exactly `size` bytes. */
export function pad(data: Uint8Array, size: number): Uint8Array {
  if (data.length > size - 2) throw new Error(`payload too large: ${data.length} > ${size - 2}`);
  const out = new Uint8Array(size);
  out[0] = data.length >> 8;
  out[1] = data.length & 0xff;
  out.set(data, 2);
  return out;
}

export function unpad(p: Uint8Array): Uint8Array {
  if (p.length < 2) throw new Error("padded payload too short");
  const len = (p[0]! << 8) | p[1]!;
  if (len > p.length - 2) throw new Error("invalid padding length");
  for (let i = 2 + len; i < p.length; i++) if (p[i] !== 0) throw new Error("non-zero padding");
  return p.slice(2, 2 + len);
}

// ───────────────────────── HPKE keys ─────────────────────────

export interface RawKeyPair {
  publicKey: Uint8Array; // 32 bytes X25519
  privateKey: Uint8Array; // 32 bytes X25519
}

export async function generateKeyPair(): Promise<RawKeyPair> {
  const kp = await suite.kem.generateKeyPair();
  return exportKeyPair(kp);
}

/** Deterministic key pair from >= 32 bytes of input keying material (RFC 9180 DeriveKeyPair). */
export async function deriveKeyPair(ikm: Uint8Array): Promise<RawKeyPair> {
  if (ikm.length < 32) throw new Error("ikm must be >= 32 bytes");
  const kp = await suite.kem.deriveKeyPair(ikm.buffer.slice(ikm.byteOffset, ikm.byteOffset + ikm.byteLength) as ArrayBuffer);
  return exportKeyPair(kp);
}

async function exportKeyPair(kp: CryptoKeyPair): Promise<RawKeyPair> {
  const pub = new Uint8Array(await suite.kem.serializePublicKey(kp.publicKey));
  const priv = new Uint8Array(await suite.kem.serializePrivateKey(kp.privateKey));
  return { publicKey: pub, privateKey: priv };
}

async function importRecipient(kp: RawKeyPair): Promise<CryptoKeyPair> {
  const ab = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
  return {
    publicKey: await suite.kem.deserializePublicKey(ab(kp.publicKey)),
    privateKey: await suite.kem.deserializePrivateKey(ab(kp.privateKey)),
  };
}

// ───────────────────────── HPKE seal / open ─────────────────────────

export interface Sealed {
  enc: Uint8Array; // 32-byte encapsulated key
  ct: Uint8Array; // ciphertext incl. 16-byte tag
}

/**
 * Seal `plaintext` (padded to `padTo`) to `recipientPublicKey`.
 * `info` binds the ciphertext to a purpose + deployment; `aad` binds it to a public handle.
 */
export async function seal(
  recipientPublicKey: Uint8Array,
  plaintext: Uint8Array,
  opts: { info: string; aad: Uint8Array; padTo: number },
): Promise<Sealed> {
  const ab = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
  const pk = await suite.kem.deserializePublicKey(ab(recipientPublicKey));
  const sender = await suite.createSenderContext({ recipientPublicKey: pk, info: ab(te.encode(opts.info)) });
  const ct = await sender.seal(ab(pad(plaintext, opts.padTo)), ab(opts.aad));
  return { enc: new Uint8Array(sender.enc), ct: new Uint8Array(ct) };
}

export async function open(
  recipient: RawKeyPair,
  sealed: Sealed,
  opts: { info: string; aad: Uint8Array },
): Promise<Uint8Array> {
  const ab = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
  const ctx = await suite.createRecipientContext({
    recipientKey: await importRecipient(recipient),
    enc: ab(sealed.enc),
    info: ab(te.encode(opts.info)),
  });
  const pt = await ctx.open(ab(sealed.ct), ab(opts.aad));
  return unpad(new Uint8Array(pt));
}

export async function sealJson(recipientPublicKey: Uint8Array, value: unknown, opts: { info: string; aad: Uint8Array; padTo: number }) {
  return seal(recipientPublicKey, te.encode(JSON.stringify(value)), opts);
}

export async function openJson<T = unknown>(recipient: RawKeyPair, sealed: Sealed, opts: { info: string; aad: Uint8Array }): Promise<T> {
  return JSON.parse(td.decode(await open(recipient, sealed, opts))) as T;
}

// ───────────────────────── domain separation ─────────────────────────

/** HPKE info string for order envelopes, bound to chain + settlement contract. */
export function orderInfo(chainId: number, settlement: string): string {
  return `DARKPOOL/order/v1/${chainId}/${settlement.toLowerCase()}`;
}

export function statusInfo(chainId: number, settlement: string): string {
  return `DARKPOOL/status/v1/${chainId}/${settlement.toLowerCase()}`;
}

export function otcInfo(chainId: number, settlement: string): string {
  return `DARKPOOL/otc/v1/${chainId}/${settlement.toLowerCase()}`;
}

// ───────────────────────── wallet-derived keys ─────────────────────────

/**
 * The message a wallet signs (personal_sign) to derive its DARKPOOL view key and history key.
 * Deterministic ECDSA (RFC 6979, used by all mainstream wallets) yields the same signature each time,
 * so keys are recoverable on any device. Smart-contract wallets with non-deterministic signatures
 * must back up the derived keys instead (documented limitation).
 */
export function keyDerivationMessage(chainId: number, settlement: string, address: string): string {
  return [
    "DARKPOOL key derivation (v1)",
    "",
    "Signing this message derives your private view key and history encryption key.",
    "It does not authorize any transaction or transfer.",
    "",
    `Chain: ${chainId}`,
    `Settlement: ${settlement.toLowerCase()}`,
    `Account: ${address.toLowerCase()}`,
  ].join("\n");
}

export interface WalletKeys {
  view: RawKeyPair; // HPKE key the matcher encrypts status updates to
  historyKey: Uint8Array; // 32-byte AES-256-GCM key for the client-encrypted history blob
  historyId: string; // opaque storage id for the encrypted history backup (not linkable to the address without the signature)
}

export async function deriveWalletKeys(signature: Uint8Array): Promise<WalletKeys> {
  if (signature.length < 64) throw new Error("signature too short");
  const salt = te.encode("DARKPOOL/keys/v1");
  const viewIkm = hkdf(sha256, signature, salt, te.encode("view"), 32);
  const historyKey = hkdf(sha256, signature, salt, te.encode("history"), 32);
  const historyId = toHex(hkdf(sha256, signature, salt, te.encode("history-id"), 16));
  return { view: await deriveKeyPair(viewIkm), historyKey, historyId };
}

// ───────────────────────── AES-256-GCM (history blobs, at-rest) ─────────────────────────

export async function aesEncrypt(key: Uint8Array, plaintext: Uint8Array, aad = new Uint8Array()): Promise<Uint8Array> {
  if (key.length !== 32) throw new Error("AES-256 key must be 32 bytes");
  const ab = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
  const k = await globalThis.crypto.subtle.importKey("raw", ab(key), "AES-GCM", false, ["encrypt"]);
  const iv = randomBytes(12);
  const ct = new Uint8Array(
    await globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv: ab(iv), additionalData: ab(aad) }, k, ab(plaintext)),
  );
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}

export async function aesDecrypt(key: Uint8Array, data: Uint8Array, aad = new Uint8Array()): Promise<Uint8Array> {
  if (key.length !== 32) throw new Error("AES-256 key must be 32 bytes");
  if (data.length < 28) throw new Error("ciphertext too short");
  const ab = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;
  const k = await globalThis.crypto.subtle.importKey("raw", ab(key), "AES-GCM", false, ["decrypt"]);
  return new Uint8Array(
    await globalThis.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: ab(data.slice(0, 12)), additionalData: ab(aad) },
      k,
      ab(data.slice(12)),
    ),
  );
}

/** HKDF-SHA256 subkey for local use (e.g. the matcher's at-rest state key). */
export function deriveSubkey(secret: Uint8Array, salt: string, info: string, length = 32): Uint8Array {
  return hkdf(sha256, secret, te.encode(salt), te.encode(info), length);
}

export { sha256 };
