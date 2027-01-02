import { readFileSync } from 'node:fs';
import { ed25519 } from '@noble/curves/ed25519.js';
import { describe, expect, it } from 'vitest';
import { fromBase58, MintKey, newSearchSecret, parseResultCode, searchSecretFrom, toBase58, utf8 } from '../src';

interface Exports {
  memory: WebAssembly.Memory;
  io_ptr(): number;
  init(n: number): number;
  run(batches: number): number;
}
// The same file the browser loads.
const wasm = new WebAssembly.Module(
  readFileSync(new URL('../../../apps/sealpad/public/sealpad-grind.wasm', import.meta.url)),
);

function search(point: string, suffix: string) {
  const e = new WebAssembly.Instance(wasm).exports as unknown as Exports;
  const io = () => new Uint8Array(e.memory.buffer, e.io_ptr(), 72);
  io().set([...fromBase58(point), ...crypto.getRandomValues(new Uint8Array(32)), ...utf8(suffix)]);
  expect(e.init(suffix.length)).toBe(1);
  while (e.run(16) === 0);
  return { offset: io().slice(0, 32), publicKey: io().slice(32, 64), negate: io()[64] === 1 };
}

describe('mint address search', () => {
  it('finds an ending; only the secret holder can sign for the address', () => {
    let negated = 0;
    for (const suffix of ['a', 'B7', 'xyz', '9Zq', '111', 'k', 'm', 'n', 'p', 'q']) {
      const secret = newSearchSecret();
      const found = search(secret.point, suffix);
      const key = MintKey.fromSearch(secret, found, suffix);
      expect(key.address).toBe(toBase58(found.publicKey));
      expect(key.address.endsWith(suffix)).toBe(true);
      expect(ed25519.verify(key.sign(utf8('tx')), utf8('tx'), key.publicKey, { zip215: false })).toBe(true);
      negated += +found.negate;
    }
    expect(negated).toBeLessThan(10);
  }, 30_000);

  it('refuses a result made for another search', () => {
    const found = search(newSearchSecret().point, 'abc');
    expect(() => MintKey.fromSearch(newSearchSecret(), found, 'abc')).toThrow(/another seal/);
  });

  it('accepts the helper program’s result code and rejects junk', () => {
    const secret = newSearchSecret();
    const f = search(secret.point, 'Hi');
    const code = toBase58(Uint8Array.of(...f.offset, +f.negate));
    expect(MintKey.fromSearch(secret, parseResultCode(` ${code}\n`), 'Hi').address.endsWith('Hi')).toBe(true);
    for (const bad of ['', '0', 'abc', toBase58(new Uint8Array(33).fill(2))])
      expect(() => parseResultCode(bad)).toThrow();
  });

  it('survives export and import', () => {
    const k = MintKey.fromScalar(searchSecretFrom(123456789n).scalar);
    expect(MintKey.importScalar(k.exportScalar()).address).toBe(k.address);
  });

  it('never reuses a nonce across different messages', () => {
    const k = MintKey.fromScalar(77n);
    const R = (m: string) => toBase58(k.sign(utf8(m)).slice(0, 32));
    expect(R('a')).not.toBe(R('b'));
  });
});
