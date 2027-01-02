import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js';
import { describe, expect, it } from 'vitest';
import { exportBackup, fromHex, generateKey, importBackup, keyFromSeed, sign, toHex, utf8, verify } from '../src';
// ML-DSA-44 "external/pure" cases from github.com/usnistgov/ACVP-Server
import vectors from './vectors/nist-ml-dsa-44.json';

describe('NIST FIPS 204 vectors', () => {
  it('key generation', () => {
    expect(vectors.keyGen.length).toBe(25);
    for (const t of vectors.keyGen)
      expect(toHex(keyFromSeed(fromHex(t.seed.toLowerCase())).publicKey)).toBe(t.pk.toLowerCase());
  });
  it('signing, deterministic and hedged', () => {
    for (const t of vectors.sigGen as { sk: string; message: string; context: string; rnd?: string; signature: string }[]) {
      const sig = ml_dsa44.sign(fromHex(t.message.toLowerCase()), fromHex(t.sk.toLowerCase()), {
        context: fromHex(t.context.toLowerCase()),
        extraEntropy: t.rnd ? fromHex(t.rnd.toLowerCase()) : false,
      });
      expect(toHex(sig)).toBe(t.signature.toLowerCase());
    }
  });
  it('verification, including the cases that must be rejected', () => {
    const results = vectors.sigVer.map((t) => {
      const ok = ml_dsa44.verify(
        fromHex(t.signature.toLowerCase()),
        fromHex(t.message.toLowerCase()),
        fromHex(t.pk.toLowerCase()),
        { context: fromHex(t.context.toLowerCase()) },
      );
      expect(ok).toBe(t.testPassed);
      return ok;
    });
    expect(new Set(results).size).toBe(2);
  });
});

describe('Sealpad wrapper', () => {
  const key = generateKey();
  const msg = utf8('launch terms');
  const sig = sign(msg, key);

  it('round-trips and rejects any change', () => {
    expect(verify(sig, msg, key.publicKey)).toBe(true);
    expect(verify(sig, utf8('launch terms.'), key.publicKey)).toBe(false);
    expect(verify(sig, msg, generateKey().publicKey)).toBe(false);
    for (const i of [0, 31, 32, 1200, 2419]) {
      const bad = sig.slice();
      bad[i]! ^= 1;
      expect(verify(bad, msg, key.publicKey)).toBe(false);
    }
  });
  it('treats malformed input as invalid instead of throwing', () => {
    expect(verify(new Uint8Array(), msg, key.publicKey)).toBe(false);
    expect(verify(sig, msg, new Uint8Array(5))).toBe(false);
    expect(verify(new Uint8Array(2420).fill(255), msg, key.publicKey)).toBe(false);
  });
  it('uses hedged signing, so two signatures differ', () => {
    expect(toHex(sign(msg, key))).not.toBe(toHex(sig));
  });
  it('restores a key from its backup and detects damage', () => {
    const text = exportBackup(key);
    expect(verify(sign(msg, importBackup(text)), msg, key.publicKey)).toBe(true);
    const j = JSON.parse(text);
    j.seed = (j.seed[0] === 'a' ? 'b' : 'a') + j.seed.slice(1);
    expect(() => importBackup(JSON.stringify(j))).toThrow(/do not match/);
    expect(() => importBackup('{}')).toThrow(/not a Sealpad/);
    expect(() => importBackup('nope')).toThrow(/not a Sealpad/);
    expect(() => importBackup('null')).toThrow(/not a Sealpad/);
  });
});
