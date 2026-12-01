import { hexToBytes, type Hex } from "viem";

/*
 * Local encryption for SHADE data at rest (history, invoices, requests, scan state).
 * AES-256-GCM with a key derived by HKDF-SHA256 from the viewing private key, so the data is
 * unreadable until the identity is unlocked, and any device holding the same identity
 * (or a watch-only export of it) can decrypt an exported backup.
 */

const enc = new TextEncoder();
const dec = new TextDecoder();

export interface Sealed {
  v: 1;
  iv: string; // base64
  ct: string; // base64
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function deriveStoreKey(viewingPrivateKey: Hex): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey("raw", new Uint8Array(hexToBytes(viewingPrivateKey)), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("shade/local-store/salt/v1"), info: enc.encode("shade/local-store/aes-gcm/v1") },
    ikm,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** JSON with bigint support (amounts and block numbers are bigints throughout SHADE). */
export const toJson = (value: unknown) => JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? { $bigint: v.toString() } : v));
export const fromJson = <T>(text: string): T =>
  JSON.parse(text, (_k, v) => (v && typeof v === "object" && typeof v.$bigint === "string" && Object.keys(v).length === 1 ? BigInt(v.$bigint) : v)) as T;

export async function seal(key: CryptoKey, value: unknown, aad: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(aad) }, key, enc.encode(toJson(value)));
  return { v: 1, iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}

export async function open<T>(key: CryptoKey, sealed: Sealed, aad: string): Promise<T> {
  if (sealed?.v !== 1) throw new Error("Unsupported data format");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(sealed.iv), additionalData: enc.encode(aad) }, key, unb64(sealed.ct));
  return fromJson<T>(dec.decode(pt));
}
