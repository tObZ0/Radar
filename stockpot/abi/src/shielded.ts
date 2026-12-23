/**
 * Zcash shielded addresses for Stockpot's ZEC payouts.
 *
 * - `checkShieldedAddress` accepts only shielded addresses: Sapling (`zs1…`) and Unified Addresses (`u1…`).
 *   Transparent (`t1…`, `t3…`, `tex1…`) addresses are refused, because a payment to them is public on the
 *   Zcash ledger. A Unified Address always carries at least one shielded receiver (ZIP 316); the payout desk
 *   still checks the receivers again before paying and pays with a fully shielded transaction.
 * - `sealShieldedAddress` encrypts the address in the holder's browser to the payout desk's public key, so the
 *   registry on Robinhood Chain stores only ciphertext. ECDH P-256 with a fresh ephemeral key, HKDF-SHA256 and
 *   AES-256-GCM, bound to the holder's wallet address. Uses only WebCrypto (browsers and Node 20+).
 *
 * Nothing here needs, or ever asks for, a seed phrase, a spending key or a viewing key.
 */

export type ZcashNetwork = "main" | "test";
export type ShieldedKind = "sapling" | "unified";
export type AddressCheck = { ok: true; kind: ShieldedKind; address: string } | { ok: false; reason: string };

const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const BECH32_CONST = 1;
const BECH32M_CONST = 0x2bc830a3;

function polymod(values: number[]): number {
  const gen = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= gen[i]!;
  }
  return chk >>> 0;
}

function hrpExpand(hrp: string): number[] {
  const out: number[] = [];
  for (const c of hrp) out.push(c.charCodeAt(0) >> 5);
  out.push(0);
  for (const c of hrp) out.push(c.charCodeAt(0) & 31);
  return out;
}

/** Decodes bech32 / bech32m without BIP-173's 90-character limit (Zcash addresses are longer). */
export function bech32Decode(input: string): { hrp: string; data: number[]; variant: "bech32" | "bech32m" } | null {
  if (input !== input.toLowerCase() && input !== input.toUpperCase()) return null;
  const str = input.toLowerCase();
  const sep = str.lastIndexOf("1");
  if (sep < 1 || sep + 7 > str.length) return null;
  const hrp = str.slice(0, sep);
  const data: number[] = [];
  for (const c of str.slice(sep + 1)) {
    const v = CHARSET.indexOf(c);
    if (v === -1) return null;
    data.push(v);
  }
  const check = polymod([...hrpExpand(hrp), ...data]);
  const variant = check === BECH32_CONST ? "bech32" : check === BECH32M_CONST ? "bech32m" : null;
  if (!variant) return null;
  return { hrp, data: data.slice(0, -6), variant };
}

const PREFIX = {
  main: { sapling: "zs", unified: "u" },
  test: { sapling: "ztestsapling", unified: "utest" },
} as const;

export function checkShieldedAddress(raw: string, network: ZcashNetwork = "main"): AddressCheck {
  const address = raw.trim();
  if (!address) return { ok: false, reason: "Enter a Zcash shielded address." };
  const lower = address.toLowerCase();
  if (/^(t1|t3|tm|t2)/.test(lower) || lower.startsWith("tex1") || lower.startsWith("textest1")) {
    return { ok: false, reason: "That is a transparent Zcash address. Payments to it are public; use a shielded address (u1… or zs1…)." };
  }
  if (lower.startsWith("zc") || lower.startsWith("ztestsprout")) {
    return { ok: false, reason: "Sprout addresses are retired. Use a Unified (u1…) or Sapling (zs1…) address." };
  }
  if (/^(0x|[13]|bc1)/.test(lower)) {
    return { ok: false, reason: "That is not a Zcash address. Copy a shielded address from your Zcash wallet." };
  }
  const decoded = bech32Decode(address);
  if (!decoded) return { ok: false, reason: "This address has a typo (its checksum does not match). Copy it again from your wallet." };
  const p = PREFIX[network];
  if (decoded.hrp === p.sapling && decoded.variant === "bech32") {
    // 43-byte payload (11-byte diversifier + 32-byte pk_d) = 69 five-bit groups
    if (decoded.data.length !== 69) return { ok: false, reason: "This Sapling address has the wrong length." };
    return { ok: true, kind: "sapling", address: lower };
  }
  if (decoded.hrp === p.unified && decoded.variant === "bech32m") {
    if (decoded.data.length < 60) return { ok: false, reason: "This Unified Address is too short." };
    return { ok: true, kind: "unified", address: lower };
  }
  const other = network === "main" ? PREFIX.test : PREFIX.main;
  if (decoded.hrp === other.sapling || decoded.hrp === other.unified) {
    return { ok: false, reason: network === "main" ? "That is a Zcash testnet address. Use a mainnet address." : "That is a Zcash mainnet address. Use a testnet address." };
  }
  return { ok: false, reason: "Not a Zcash shielded address. Use a Unified (u1…) or Sapling (zs1…) address." };
}

// ------------------------------------------------------------------ sealing

export const SEALED_VERSION = 1;
const INFO = new TextEncoder().encode("stockpot/shielded-address/v1");
/** Copies into a plain ArrayBuffer-backed view, which is what WebCrypto's types accept. */
const buf = (b: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(b);

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new Error("WebCrypto is not available");
  return s;
}

export function hexToBytes(hex: string): Uint8Array {
  const h = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (h.length % 2 !== 0 || /[^0-9a-f]/i.test(h)) throw new Error("bad hex");
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function bytesToHex(b: Uint8Array): `0x${string}` {
  return `0x${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}`;
}

async function aesKey(shared: ArrayBuffer, epk: Uint8Array, usage: "encrypt" | "decrypt"): Promise<CryptoKey> {
  const s = subtle();
  const hk = await s.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  return s.deriveKey({ name: "HKDF", hash: "SHA-256", salt: buf(epk), info: INFO }, hk, { name: "AES-GCM", length: 256 }, false, [usage]);
}

const aad = (holder: string) => new TextEncoder().encode(holder.toLowerCase());

/**
 * Encrypts a shielded address to the desk's public key (65-byte uncompressed P-256 point).
 * Output: 0x01 || ephemeral public key (65) || IV (12) || AES-GCM ciphertext + tag.
 */
export async function sealShieldedAddress(address: string, deskPublicKey: Uint8Array, holder: string): Promise<Uint8Array> {
  const s = subtle();
  const pub = await s.importKey("raw", buf(deskPublicKey), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const eph = await s.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const shared = await s.deriveBits({ name: "ECDH", public: pub }, eph.privateKey, 256);
  const epk = new Uint8Array(await s.exportKey("raw", eph.publicKey));
  const key = await aesKey(shared, epk, "encrypt");
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await s.encrypt({ name: "AES-GCM", iv, additionalData: aad(holder) }, key, new TextEncoder().encode(address)));
  const out = new Uint8Array(1 + epk.length + iv.length + ct.length);
  out[0] = SEALED_VERSION;
  out.set(epk, 1);
  out.set(iv, 1 + epk.length);
  out.set(ct, 1 + epk.length + iv.length);
  return out;
}

/** Desk side: decrypts a sealed address. Throws if it was sealed for another key or another wallet. */
export async function openShieldedAddress(sealed: Uint8Array, deskPrivateKey: CryptoKey, holder: string): Promise<string> {
  if (sealed[0] !== SEALED_VERSION || sealed.length < 1 + 65 + 12 + 16) throw new Error("unsupported sealed address");
  const s = subtle();
  const epk = buf(sealed.slice(1, 66));
  const iv = buf(sealed.slice(66, 78));
  const ct = buf(sealed.slice(78));
  const pub = await s.importKey("raw", epk, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = await s.deriveBits({ name: "ECDH", public: pub }, deskPrivateKey, 256);
  const key = await aesKey(shared, epk, "decrypt");
  const plain = await s.decrypt({ name: "AES-GCM", iv, additionalData: aad(holder) }, key, ct);
  return new TextDecoder().decode(plain);
}

/** Desk key management: the public half goes on-chain, the private half (PKCS#8) stays with the desk. */
export async function generateDeskKeyPair(): Promise<{ publicKeyHex: `0x${string}`; privateKeyPkcs8Base64: string }> {
  const s = subtle();
  const kp = await s.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const pub = new Uint8Array(await s.exportKey("raw", kp.publicKey));
  const pkcs8 = new Uint8Array(await s.exportKey("pkcs8", kp.privateKey));
  return { publicKeyHex: bytesToHex(pub), privateKeyPkcs8Base64: btoa(String.fromCharCode(...pkcs8)) };
}

export async function importDeskPrivateKey(pkcs8Base64: string): Promise<CryptoKey> {
  const der = Uint8Array.from(atob(pkcs8Base64), (c) => c.charCodeAt(0));
  return subtle().importKey("pkcs8", der, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
}

// ------------------------------------------------------------------ units

export const ZAT_PER_ZEC = 100_000_000n;

export function formatZec(zat: bigint, digits = 4): string {
  const whole = zat / ZAT_PER_ZEC;
  const frac = (zat % ZAT_PER_ZEC).toString().padStart(8, "0").slice(0, digits).replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole.toString();
}
