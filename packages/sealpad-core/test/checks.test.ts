import { ed25519 } from '@noble/curves/ed25519.js';
import { describe, expect, it } from 'vitest';
import {
  encodeRecord, generateKey, runChecks, sign, utf8, type Bundle, type ChainInput, type CheckId, type CheckInput,
} from '../src';
import { addressEnding, coinFor, mintFor, record, sealed, tie } from './helpers';

const good = sealed();
const mint = mintFor(good);
const chain: ChainInput = { kind: 'found', coin: coinFor(mint) };
const all: CheckInput = { bundle: good, mint, chain };
const statuses = (i: CheckInput) =>
  Object.fromEntries(runChecks(i).checks.map((c) => [c.id, c.status])) as Record<CheckId, string>;
const PASS = { record: 'pass', signature: 'pass', signer: 'pass', fingerprint: 'pass', solana: 'pass' };
const withCoin = (patch: object): CheckInput => ({
  ...all,
  chain: { kind: 'found', coin: { ...coinFor(mint), ...patch } },
});

describe('the five checks', () => {
  it('all pass for a genuine coin', () => {
    const r = runChecks(all);
    expect(statuses(all)).toEqual(PASS);
    expect(r.seal).toBe('valid');
    expect(r.walletTie).toBe('tied');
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

  it.each([['ML-DSA-44', 5], ['SLH-DSA-128s', 5000]])('a bad %s signature alone fails the step', (name, at) => {
    const signature = good.signature.slice();
    signature[at]! ^= 1;
    const bundle = { ...good, signature };
    const m = mintFor(bundle);
    const r = runChecks({ bundle: { ...bundle, walletSignature: tie(m) }, mint: m, chain: { kind: 'found', coin: coinFor(m) } });
    expect(r.checks.map((c) => c.status)).toEqual(['pass', 'failed', 'pass', 'pass', 'pass']);
    expect(r.seal).toBe('failed');
    expect(r.checks[1]!.details.filter((d) => d.endsWith('not valid.'))).toEqual([`${name}: not valid.`]);
  });

  it('a non-canonical record fails step 1 even when properly signed', () => {
    const raw = utf8(`${new TextDecoder().decode(good.record)} `);
    const s = { ...good, record: raw };
    expect(statuses({ ...all, bundle: s })).toMatchObject({ record: 'failed', signer: 'not-checked', solana: 'not-checked' });
  });

  it('a swapped public key fails the signer step', () => {
    const other = generateKey();
    const swapped = { ...good, publicKey: other.publicKey, signature: sign(good.record, other) };
    const bundle: Bundle = { ...swapped, walletSignature: tie(mintFor(swapped)) };
    const r = runChecks({ bundle, mint: mintFor(bundle), chain: { kind: 'found', coin: coinFor(mintFor(bundle)) } });
    expect(r.checks.map((c) => c.status)).toEqual(['pass', 'pass', 'failed', 'pass', 'pass']);
    expect(r.seal).toBe('failed');
  });

  it('reports the wallet tie separately, and fails on a forged one', () => {
    const { walletSignature: _, ...untied } = good;
    const r = runChecks({ ...all, bundle: untied });
    expect(r.seal).toBe('valid');
    expect(r.walletTie).toBe('not-tied');
    expect(r.checks[2]!.details.join()).toMatch(/Not tied/);
    const impostor = ed25519.keygen();
    const forged = { ...good, walletSignature: ed25519.sign(utf8('x'), impostor.secretKey) };
    expect(runChecks({ ...all, bundle: forged }).walletTie).toBe('invalid');
    expect(statuses({ ...all, bundle: forged }).signer).toBe('failed');
  });

  it('a record reused for a second address with the same ending is caught', () => {
    const fp = mint.slice(-6);
    let copy = mint;
    for (const c of 'abcdefgh') if (copy === mint) copy = `${mint.slice(0, 10)}${c}${mint.slice(11)}`;
    expect(copy.endsWith(fp) && copy !== mint).toBe(true);
    const on = { mint: copy, chain: { kind: 'found', coin: coinFor(copy) } as ChainInput };
    expect(statuses({ bundle: good, ...on })).toEqual({ ...PASS, signer: 'failed' });
    const { walletSignature: _, ...stripped } = good;
    expect(runChecks({ bundle: stripped, ...on }).walletTie).toBe('not-tied');
  });

  it('a wrong ending fails the fingerprint step only', () => {
    const wrong = addressEnding('111111');
    const s = statuses({ bundle: { ...good, walletSignature: tie(wrong) }, mint: wrong, chain: { kind: 'found', coin: coinFor(wrong) } });
    expect(s).toEqual({ ...PASS, fingerprint: 'failed' });
  });

  it('no address: the address steps are not checked', () => {
    const r = runChecks({ bundle: good });
    expect(r.checks.map((c) => c.status)).toEqual(['pass', 'pass', 'pass', 'not-checked', 'not-checked']);
    expect(r.walletTie).toBe('unknown');
    expect(r.seal).toBe('incomplete');
  });

  it.each([
    ['mint', { mint: addressEnding('zzzzzz') }],
    ['name', { name: 'Test  Coin' }],
    ['ticker', { ticker: 'test' }],
    ['creator', { creator: mint }],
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
    expect(statuses(withCoin({ creator: mint, creatorIsProgram: true })).solana).toBe('not-checked');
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
