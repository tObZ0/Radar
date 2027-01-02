import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js';
import { slh_dsa_sha2_128s } from '@noble/post-quantum/slh-dsa.js';
import { describe, expect, it } from 'vitest';
import { algorithms, exportBackup, fromHex, generateKey, importBackup, keyFromSeed, sign, toHex, utf8, verify, verifyEach } from '../src';
// "External/pure" cases from github.com/usnistgov/ACVP-Server
import vectors from './vectors/nist-ml-dsa-44.json';
import slhVectors from './vectors/nist-slh-dsa-sha2-128s.json';

const hex = (s: string) => fromHex(s.toLowerCase());

describe('NIST FIPS 204 vectors (ML-DSA-44)', () => {
  it('key generation', () => {
    expect(vectors.keyGen.length).toBe(25);
    for (const t of vectors.keyGen)
      expect(toHex(keyFromSeed(hex(t.seed)).publicKey)).toBe(t.pk.toLowerCase());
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

describe('NIST FIPS 205 vectors (SLH-DSA-SHA2-128s)', () => {
  it('key generation', () => {
    expect(slhVectors.keyGen.length).toBe(10);
    for (const t of slhVectors.keyGen)
      expect(toHex(keyFromSeed(hex('00'.repeat(32) + t.seed)).publicKey.slice(1312))).toBe(t.pk.toLowerCase());
  }, 30_000);
  it('signing, deterministic and hedged', () => {
    const cases = slhVectors.sigGen as { sk: string; message: string; context: string; rnd?: string; signature: string }[];
    expect(cases.length).toBe(6);
    for (const t of cases) {
      const sig = slh_dsa_sha2_128s.sign(hex(t.message), hex(t.sk), {
        context: hex(t.context),
        extraEntropy: t.rnd ? hex(t.rnd) : false,
      });
      expect(toHex(sig)).toBe(t.signature.toLowerCase());
    }
  }, 60_000);
  it('verification, including the cases that must be rejected', () => {
    const results = slhVectors.sigVer.map((t) => {
      let ok = false;
      try {
        ok = slh_dsa_sha2_128s.verify(hex(t.signature), hex(t.message), hex(t.pk), { context: hex(t.context) });
      } catch {
        // A wrong length throws; `verifyEach` treats that as invalid too.
      }
      expect(ok, t.reason).toBe(t.testPassed);
      return ok;
    });
    expect(results.length).toBe(14);
    expect(new Set(results).size).toBe(2);
  });
});

describe('Sealpad wrapper', () => {
  const key = generateKey(true);
  const msg = utf8('launch terms');
  const sig = sign(msg, key);

  it('round-trips and rejects any change', () => {
    expect(verify(sig, msg, key.publicKey)).toBe(true);
    expect(verify(sig, utf8('launch terms.'), key.publicKey)).toBe(false);
    expect(verify(sig, msg, generateKey(true).publicKey)).toBe(false);
    for (const i of [0, 31, 32, 1200, 2419, 2420, 2436, 6000, 10275]) {
      const bad = sig.slice();
      bad[i]! ^= 1;
      expect(verify(bad, msg, key.publicKey)).toBe(false);
    }
  });
  it('with a second key, needs both signatures and says which one is wrong', () => {
    const other = sign(msg, generateKey(true));
    const valid = (s: Uint8Array) => verifyEach(s, msg, key.publicKey).map((r) => r.valid);
    const mix = (ml: Uint8Array, slh: Uint8Array) => Uint8Array.from([...ml.slice(0, 2420), ...slh.slice(2420)]);
    expect(valid(sig)).toEqual([true, true]);
    expect(valid(mix(sig, other))).toEqual([true, false]);
    expect(valid(mix(other, sig))).toEqual([false, true]);
    expect(verify(mix(sig, other), msg, key.publicKey)).toBe(false);
    expect(verify(mix(other, sig), msg, key.publicKey)).toBe(false);
    // The second signature cannot be left out while the key calls for it
    expect(verify(sig.slice(0, 2420), msg, key.publicKey)).toBe(false);
  });
  it('works with ML-DSA-44 alone', () => {
    const one = generateKey(false);
    const s = sign(msg, one);
    expect([one.publicKey.length, s.length]).toEqual([1312, 2420]);
    expect(verifyEach(s, msg, one.publicKey)).toEqual([{ name: 'ML-DSA-44', valid: true }]);
    expect(algorithms(one.publicKey)).toBe('ML-DSA-44');
    expect(importBackup(exportBackup(one))).toEqual(one);
  });
  it('treats malformed input as invalid instead of throwing', () => {
    expect(verify(new Uint8Array(), msg, key.publicKey)).toBe(false);
    expect(verify(sig, msg, new Uint8Array(5))).toBe(false);
    expect(verify(new Uint8Array(10276).fill(255), msg, key.publicKey)).toBe(false);
  });
  it('uses hedged signing, so two signatures differ', () => {
    const again = sign(msg, key);
    expect(toHex(again.slice(0, 2420))).not.toBe(toHex(sig.slice(0, 2420)));
    expect(toHex(again.slice(2420))).not.toBe(toHex(sig.slice(2420)));
  });
  it('restores a key from its backup and detects damage', () => {
    const text = exportBackup(key);
    expect(verify(sign(msg, importBackup(text)), msg, key.publicKey)).toBe(true);
    const j = JSON.parse(text);
    j.seed = (j.seed[0] === 'a' ? 'b' : 'a') + j.seed.slice(1);
    expect(() => importBackup(JSON.stringify(j))).toThrow(/do not match/);
    j.seed = JSON.parse(text).seed.slice(0, 66);
    expect(() => importBackup(JSON.stringify(j))).toThrow(/not valid/);
    expect(() => importBackup('{}')).toThrow(/not a Sealpad/);
    expect(() => importBackup('nope')).toThrow(/not a Sealpad/);
    expect(() => importBackup('null')).toThrow(/not a Sealpad/);
  });
});
