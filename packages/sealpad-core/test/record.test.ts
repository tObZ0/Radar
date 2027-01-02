import { describe, expect, it } from 'vitest';
import {
  decodeBundle, decodeRecord, encodeBundle, encodeRecord, fromHex, keyFromSeed, mintKeyFrom, newMintKey, recordErrors,
  utf8, verify, verifyWalletStatement, walletStatement, type LaunchRecord,
} from '../src';
import { record, sealed } from './helpers';
import spec from './vectors/sealpad-v3.json';

const text = (b: Uint8Array) => new TextDecoder().decode(b);

describe('launch record', () => {
  it('round-trips', () => {
    expect(decodeRecord(encodeRecord(record))).toEqual(record);
    const odd = { ...record, name: 'Señor "Ñ" \\ 🐸' };
    expect(decodeRecord(encodeRecord(odd))).toEqual(odd);
  });
  it('has exactly the published fields', () => {
    expect(Object.keys(JSON.parse(text(encodeRecord(record))))).toEqual(
      ['v', 'name', 'ticker', 'supply', 'creator', 'mint', 'publicKey', 'venue'],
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
      JSON.stringify({ ...j, extra: 'x' }),
      JSON.stringify({ name: j.name, ...j }),
    ])
      expect(() => decodeRecord(utf8(bad)), bad.slice(0, 40)).toThrow();
    for (const bad of ['null', '[]', '1', '{}', '']) expect(() => decodeRecord(utf8(bad))).toThrow();
    expect(() => decodeRecord(Uint8Array.of(0xff))).toThrow(/UTF-8/);
  });
  it('rejects records from earlier versions', () => {
    const { mint: _, ...old } = JSON.parse(text(encodeRecord(record)));
    expect(() => decodeRecord(utf8(JSON.stringify({ ...old, v: 'sealpad-record-v2' })))).toThrow(/sealpad-record-v3/);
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
      [{ mint: 'abc' }, 'mint'],
      [{ publicKey: new Uint8Array(1343) }, 'publicKey'],
      [{ venue: 'raydium' as never }, 'venue'],
    ];
    for (const [patch, field] of bad)
      expect(recordErrors({ ...record, ...patch })[field], JSON.stringify(patch)).toBeTruthy();
    expect(recordErrors({ ...record, supply: '18446744073709', venue: 'meteora' })).toEqual({});
  });
});

describe('published test vector', () => {
  it('matches SPEC.md', () => {
    const bytes = utf8(spec.record);
    const r = decodeRecord(bytes);
    expect(r.publicKey).toEqual(keyFromSeed(fromHex(spec.seedHex)).publicKey);
    expect(verify(fromHex(spec.signatureHex), bytes, r.publicKey)).toBe(true);
    expect(walletStatement(r)).toBe(spec.walletStatement);
    expect(verifyWalletStatement(fromHex(spec.walletSignatureHex), r)).toBe(true);
  });
});

describe('mint key', () => {
  it('is random and restores from its secret', () => {
    const k = newMintKey();
    expect(newMintKey().address).not.toBe(k.address);
    expect(mintKeyFrom(k.secret)).toEqual(k);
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
    expect(() => decodeBundle(JSON.stringify({ format: 'sealpad-bundle-v3' }))).toThrow(/"record"/);
    expect(() => decodeBundle(' '.repeat(50_000))).toThrow(/too large/);
  });
});
