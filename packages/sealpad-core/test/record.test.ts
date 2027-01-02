import { describe, expect, it } from 'vitest';
import {
  decodeBundle, decodeRecord, encodeBundle, encodeRecord, fingerprint, fromHex, keyFromSeed, recordErrors,
  toBase58, utf8, verify, type LaunchRecord,
} from '../src';
import { record, sealed } from './helpers';
import spec from './vectors/sealpad-v2.json';

const text = (b: Uint8Array) => new TextDecoder().decode(b);

describe('launch record', () => {
  it('round-trips', () => {
    expect(decodeRecord(encodeRecord(record))).toEqual(record);
    const odd = { ...record, name: 'Señor "Ñ" \\ 🐸' };
    expect(decodeRecord(encodeRecord(odd))).toEqual(odd);
  });
  it('does not mention a mint', () => {
    expect(Object.keys(JSON.parse(text(encodeRecord(record))))).toEqual(
      ['v', 'name', 'ticker', 'supply', 'creator', 'publicKey', 'venue'],
    );
  });
  it('rejects bytes that mean the same but are not canonical', () => {
    const t = text(encodeRecord(record));
    const j = JSON.parse(t);
    for (const bad of [
      ` ${t}`,
      `${t}\n`,
      `\ufeff${t}`,
      t.replace('"name":', '"name": '),
      t.replace('Test', '\\u0054est'),
      t.replace('{"v"', '{"name":"Other","v"'),
      JSON.stringify({ ...j, mint: 'x' }),
      JSON.stringify({ name: j.name, ...j }),
    ])
      expect(() => decodeRecord(utf8(bad)), bad.slice(0, 40)).toThrow();
    for (const bad of ['null', '[]', '1', '{}', '']) expect(() => decodeRecord(utf8(bad))).toThrow();
    expect(() => decodeRecord(Uint8Array.of(0xff))).toThrow(/UTF-8/);
  });
  it('rejects a version 1 record, which has one signature only', () => {
    const j = JSON.parse(text(encodeRecord(record)));
    expect(() => decodeRecord(utf8(JSON.stringify({ ...j, v: 'sealpad-record-v1' })))).toThrow(/sealpad-record-v2/);
    expect(recordErrors({ ...record, publicKey: record.publicKey.slice(0, 1312) }).publicKey).toBeTruthy();
  });
  it('refuses fields that could mislead or never match the chain', () => {
    const bad: [Partial<LaunchRecord>, keyof LaunchRecord][] = [
      [{ name: '' }, 'name'],
      [{ name: ' x' }, 'name'],
      [{ name: 'a\u202eb' }, 'name'],
      [{ name: 'a\u200bb' }, 'name'],
      [{ name: 'a\nb' }, 'name'],
      [{ name: '\ud800' }, 'name'],
      [{ name: 'e\u0301' }, 'name'],
      [{ name: 'é'.repeat(17) }, 'name'],
      [{ ticker: 'ELEVENCHARS' }, 'ticker'],
      [{ supply: '0' }, 'supply'],
      [{ supply: '01' }, 'supply'],
      [{ supply: '1.5' }, 'supply'],
      [{ supply: '5' }, 'supply'],
      [{ supply: '18446744073710', venue: 'meteora' }, 'supply'],
      [{ creator: 'abc' }, 'creator'],
      [{ venue: 'raydium' as never }, 'venue'],
    ];
    for (const [patch, field] of bad)
      expect(recordErrors({ ...record, ...patch })[field], JSON.stringify(patch)).toBeTruthy();
    expect(recordErrors({ ...record, supply: '18446744073709', venue: 'meteora' })).toEqual({});
  });
});

describe('fingerprint', () => {
  it('matches the published vector in SPEC.md', () => {
    const sig = fromHex(spec.signatureHex);
    const bytes = utf8(spec.record);
    expect(text(encodeRecord(decodeRecord(bytes)))).toBe(spec.record);
    expect(toBase58(decodeRecord(bytes).publicKey)).toBe(toBase58(keyFromSeed(fromHex(spec.seedHex)).publicKey));
    expect(verify(sig, bytes, decodeRecord(bytes).publicKey)).toBe(true);
    expect(fingerprint(sig)).toBe(spec.fingerprint);
  });
  it('is six characters Solana addresses can contain', () => {
    for (let i = 0; i < 300; i++)
      expect(fingerprint(Uint8Array.of(i, i >> 8))).toMatch(/^[1-9A-HJ-NP-Za-km-z]{6}$/);
  });
});

describe('bundle file', () => {
  it('round-trips and ignores bad hints', () => {
    const b = sealed();
    expect(decodeBundle(encodeBundle({ ...b, network: 'devnet' }))).toEqual({ ...b, network: 'devnet' });
    const j = JSON.parse(encodeBundle(b));
    expect(decodeBundle(JSON.stringify({ ...j, mint: '<script>', network: 'x' }))).toEqual(b);
  });
  it('explains what is wrong with a bad file', () => {
    expect(() => decodeBundle('hi')).toThrow(/not JSON/);
    expect(() => decodeBundle('null')).toThrow(/format/);
    expect(() => decodeBundle(JSON.stringify({ format: 'sealpad-bundle-v2' }))).toThrow(/"record"/);
    expect(() => decodeBundle(' '.repeat(50_000))).toThrow(/too large/);
  });
});
