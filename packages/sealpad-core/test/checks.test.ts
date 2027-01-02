import { ed25519 } from '@noble/curves/ed25519.js';
import { describe, expect, it } from 'vitest';
import {
  encodeRecord, generateKey, newMintKey, runChecks, utf8, walletStatement, type Bundle, type ChainInput, type CheckId, type CheckInput,
} from '../src';
import { coinFor, mint, record, sealed, tie } from './helpers';

const good = sealed();
const other = newMintKey().address;
const chain: ChainInput = { kind: 'found', coin: coinFor(mint) };
const all: CheckInput = { bundle: good, mint, chain };
const statuses = (i: CheckInput) =>
  Object.fromEntries(runChecks(i).checks.map((c) => [c.id, c.status])) as Record<CheckId, string>;
const PASS = { record: 'pass', signature: 'pass', signer: 'pass', address: 'pass', solana: 'pass' };
const withCoin = (patch: object): CheckInput => ({
  ...all,
  chain: { kind: 'found', coin: { ...coinFor(mint), ...patch } },
});

describe('the five checks', () => {
  it('all pass for a genuine coin', () => {
    const r = runChecks(all);
    expect(statuses(all)).toEqual(PASS);
    expect(r.seal).toBe('valid');
  });

  it('nothing loaded: nothing is checked, and nothing passes', () => {
    const r = runChecks({ mint, chain, bundleMissing: 'No record is published for this address.' });
    expect(r.checks.every((c) => c.status === 'not-checked')).toBe(true);
    expect(r.seal).toBe('incomplete');
    expect(r.checks[0]!.summary).toMatch(/No record is published/);
  });

  it('a changed record fails the signature', () => {
    const bundle = { ...good, record: encodeRecord({ ...record, name: 'Fake Coin' }) };
    expect(statuses({ ...all, bundle })).toEqual({ ...PASS, signature: 'failed', solana: 'failed' });
  });

  it('all pass with ML-DSA-44 alone', () => {
    const one = generateKey(false);
    const r = { ...record, publicKey: one.publicKey };
    const report = runChecks({ ...all, bundle: sealed(r, one) });
    expect(report.seal).toBe('valid');
    expect(report.checks[1]!.details).toEqual(['ML-DSA-44: valid.']);
  });

  it.each([['ML-DSA-44', 5], ['SLH-DSA-128s', 5000]])('a bad %s signature alone fails the step', (name, at) => {
    const signature = good.signature.slice();
    signature[at]! ^= 1;
    const i = { ...all, bundle: { ...good, signature } };
    expect(statuses(i)).toEqual({ ...PASS, signature: 'failed' });
    expect(runChecks(i).checks[1]!.details.filter((d) => d.endsWith('not valid.'))).toEqual([`${name}: not valid.`]);
  });

  it('the second signature cannot be stripped', () => {
    const signature = good.signature.slice(0, 2420);
    expect(statuses({ ...all, bundle: { ...good, signature } }).signature).toBe('failed');
    const publicKey = good.publicKey.slice(0, 1312);
    expect(statuses({ ...all, bundle: { ...good, signature, publicKey } })).toEqual({ ...PASS, signer: 'failed' });
  });

  it('a non-canonical record fails step 1 even when properly signed', () => {
    const raw = utf8(`${new TextDecoder().decode(good.record)} `);
    const s = { ...good, record: raw };
    expect(statuses({ ...all, bundle: s })).toMatchObject({ record: 'failed', signer: 'not-checked', address: 'not-checked', solana: 'not-checked' });
  });

  it('a swapped public key fails the signer step', () => {
    const thief = generateKey(true);
    const bundle: Bundle = { ...sealed(record, thief), walletSignature: good.walletSignature };
    expect(statuses({ ...all, bundle })).toEqual({ ...PASS, signer: 'failed' });
  });

  it('a stranger cannot seal a coin in someone else’s name', () => {
    const stranger = generateKey(true);
    const r = { ...record, publicKey: stranger.publicKey };
    const impostor = ed25519.keygen();
    for (const walletSignature of [undefined, good.walletSignature, ed25519.sign(utf8(walletStatement(r)), impostor.secretKey)])
      expect(statuses({ ...all, bundle: { ...sealed(r, stranger), walletSignature } })).toEqual({ ...PASS, signer: 'failed' });
  });

  it('a record used for another coin fails, even one that looks the same', () => {
    const on: CheckInput = { bundle: good, mint: other, chain: { kind: 'found', coin: coinFor(other) } };
    expect(statuses(on)).toEqual({ ...PASS, address: 'failed' });
  });

  it('a wallet statement for another coin does not count', () => {
    const walletSignature = tie({ ...record, mint: other });
    expect(statuses({ ...all, bundle: { ...good, walletSignature } })).toEqual({ ...PASS, signer: 'failed' });
  });

  it('no address: the address steps are not checked', () => {
    const r = runChecks({ bundle: good });
    expect(r.checks.map((c) => c.status)).toEqual(['pass', 'pass', 'pass', 'not-checked', 'not-checked']);
    expect(r.seal).toBe('incomplete');
  });

  it.each([
    ['mint', { mint: other }],
    ['name', { name: 'Test  Coin' }],
    ['ticker', { ticker: 'test' }],
    ['creator', { creator: other }],
    ['venue', { venue: 'meteora' }],
    ['a larger supply', { supply: 1_000_000_001n * 1_000_000n }],
    ['decimals', { decimals: 9 }],
  ])('a different %s on chain fails the Solana step', (_, patch) => {
    expect(statuses(withCoin(patch))).toEqual({ ...PASS, solana: 'failed' });
  });

  it('burned supply is noted, not failed', () => {
    expect(statuses(withCoin({ supply: 5n })).solana).toBe('pass');
  });

  it.each([
    ['name', { name: undefined }],
    ['creator', { creator: undefined }],
    ['venue', { venue: undefined }],
  ])('an unreadable %s is not checked, never a pass', (_, patch) => {
    const r = runChecks(withCoin(patch));
    expect(r.checks[4]!.status).toBe('not-checked');
    expect(r.seal).toBe('incomplete');
  });

  it('a program account in the creator slot matches if named, else is not checked', () => {
    expect(statuses(withCoin({ creator: other, creatorIsProgram: true })).solana).toBe('not-checked');
    expect(statuses(withCoin({ creatorIsProgram: true })).solana).toBe('pass');
  });

  it('a mismatch outranks an unreadable field', () => {
    expect(statuses(withCoin({ name: 'Other', creator: undefined })).solana).toBe('failed');
  });

  it('an RPC outage is not checked; a missing token is a failure', () => {
    expect(statuses({ ...all, chain: { kind: 'unavailable', reason: 'down' } }).solana).toBe('not-checked');
    expect(statuses({ ...all, chain: undefined }).solana).toBe('not-checked');
    expect(statuses({ ...all, chain: { kind: 'missing', network: 'devnet' } }).solana).toBe('failed');
  });
});
