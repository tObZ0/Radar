import { describe, expect, it } from "vitest";
import vec from "./rfc9180-x25519-sha256-chacha20.json";
import {
  aesDecrypt, aesEncrypt, deriveKeyPair, deriveWalletKeys, fromHex, generateKeyPair, open, openJson, ORDER_PAD,
  orderInfo, pad, seal, sealJson, statusInfo, suite, toHex, unpad,
} from "../src/index";

const ab = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

describe("RFC 9180 test vector (mode_base, DHKEM X25519, HKDF-SHA256, ChaCha20-Poly1305)", () => {
  it("DeriveKeyPair(ikmR) reproduces pkRm/skRm", async () => {
    const kp = await deriveKeyPair(fromHex(vec.ikmR));
    expect(toHex(kp.publicKey).slice(2)).toBe(vec.pkRm);
    expect(toHex(kp.privateKey).slice(2)).toBe(vec.skRm);
  });

  it("opens the published ciphertexts", async () => {
    const kp = await deriveKeyPair(fromHex(vec.ikmR));
    const ctx = await suite.createRecipientContext({
      recipientKey: {
        publicKey: await suite.kem.deserializePublicKey(ab(kp.publicKey)),
        privateKey: await suite.kem.deserializePrivateKey(ab(kp.privateKey)),
      },
      enc: ab(fromHex(vec.enc)),
      info: ab(fromHex(vec.info)),
    });
    for (const e of vec.encryptions) {
      const pt = new Uint8Array(await ctx.open(ab(fromHex(e.ct)), ab(fromHex(e.aad))));
      expect(toHex(pt).slice(2)).toBe(e.pt);
    }
  });
});

describe("padding", () => {
  it("round-trips and has fixed size", () => {
    const d = new TextEncoder().encode("hello");
    const p = pad(d, 64);
    expect(p.length).toBe(64);
    expect(unpad(p)).toEqual(d);
  });
  it("rejects oversize and malformed padding", () => {
    expect(() => pad(new Uint8Array(63), 64)).toThrow();
    const p = pad(new Uint8Array([1, 2]), 16);
    p[15] = 1;
    expect(() => unpad(p)).toThrow();
  });
});

describe("envelopes", () => {
  const info = orderInfo(99901, "0x00000000000000000000000000000000000000aa");
  const aad = new TextEncoder().encode("handle-1");

  it("seal/open JSON round-trip; ciphertext length is constant", async () => {
    const r = await generateKeyPair();
    const a = await sealJson(r.publicKey, { x: 1 }, { info, aad, padTo: ORDER_PAD });
    const b = await sealJson(r.publicKey, { x: "a much longer payload".repeat(20) }, { info, aad, padTo: ORDER_PAD });
    expect(a.ct.length).toBe(b.ct.length);
    expect(await openJson(r, a, { info, aad })).toEqual({ x: 1 });
  });

  it("fails with wrong key, wrong aad (handle swap) or wrong info (cross-deployment)", async () => {
    const r = await generateKeyPair();
    const other = await generateKeyPair();
    const s = await seal(r.publicKey, new Uint8Array([1]), { info, aad, padTo: 64 });
    await expect(open(other, s, { info, aad })).rejects.toThrow();
    await expect(open(r, s, { info, aad: new TextEncoder().encode("handle-2") })).rejects.toThrow();
    await expect(open(r, s, { info: statusInfo(99901, "0xaa"), aad })).rejects.toThrow();
  });

  it("detects ciphertext tampering", async () => {
    const r = await generateKeyPair();
    const s = await seal(r.publicKey, new Uint8Array([1, 2, 3]), { info, aad, padTo: 64 });
    s.ct[5]! ^= 1;
    await expect(open(r, s, { info, aad })).rejects.toThrow();
  });
});

describe("wallet-derived keys", () => {
  it("are deterministic per signature and distinct across signatures", async () => {
    const sig = new Uint8Array(65).fill(7);
    const a = await deriveWalletKeys(sig);
    const b = await deriveWalletKeys(sig);
    const c = await deriveWalletKeys(new Uint8Array(65).fill(8));
    expect(a.view.publicKey).toEqual(b.view.publicKey);
    expect(a.historyKey).toEqual(b.historyKey);
    expect(a.historyId).toBe(b.historyId);
    expect(a.view.publicKey).not.toEqual(c.view.publicKey);
    expect(a.historyKey).not.toEqual(a.view.privateKey);
  });
});

describe("AES-256-GCM", () => {
  it("round-trips and authenticates", async () => {
    const key = new Uint8Array(32).fill(1);
    const ct = await aesEncrypt(key, new Uint8Array([9, 9]), new Uint8Array([1]));
    expect(await aesDecrypt(key, ct, new Uint8Array([1]))).toEqual(new Uint8Array([9, 9]));
    await expect(aesDecrypt(key, ct, new Uint8Array([2]))).rejects.toThrow();
  });
});
