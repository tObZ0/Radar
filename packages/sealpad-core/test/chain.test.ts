import { describe, expect, it } from 'vitest';
import { curveMarket, findPda, fromBase58, parseMint, PROGRAMS, readCoin, riskFlags, toBase64, utf8, type Rpc } from '../src';
import { addressEnding, coinFor, creator } from './helpers';

const mint = addressEnding('abcdef');
const owner = creator;
const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24];
const u64 = (n: bigint) => [...new Uint8Array(new BigUint64Array([n]).buffer)];
const str = (s: string) => [...u32(utf8(s).length), ...utf8(s)];
const ZERO = new Uint8Array(32);

const mintBase = (auth = false) => [
  ...u32(+auth), ...(auth ? fromBase58(owner) : ZERO), ...u64(10n ** 15n), 6, 1, ...u32(0), ...ZERO,
];
const tlv = (type: number, data: number[]) => [type, 0, data.length & 255, data.length >> 8, ...data];
const mint2022 = (ext: number[], auth = false) =>
  Uint8Array.from([...mintBase(auth), ...new Uint8Array(83), 1, ...ext]);
const metaExt = [
  ...tlv(18, [...ZERO, ...fromBase58(mint)]),
  ...tlv(19, [...ZERO, ...fromBase58(mint), ...str('Test Coin'), ...str('TEST'), ...str('https://x'), ...u32(0)]),
];
const pumpCurve = (creator: string) =>
  Uint8Array.from([
    23, 183, 248, 55, 96, 216, 172, 96,
    ...u64(1_073_000_000_000_000n), ...u64(30_000_000_000n), ...u64(793_100_000_000_000n), ...u64(2_500_000_000n), ...u64(10n ** 15n),
    0, ...fromBase58(creator), 0, 0, ...ZERO,
  ]);

const raw = (o: string, d: Uint8Array) => ({ owner: o, data: [toBase64(d), 'base64'] });
const fake = (accounts: unknown[], rest: Record<string, unknown> = {}): Rpc =>
  (async (method: string) => {
    if (method === 'getMultipleAccounts') return { value: accounts };
    if (method in rest) return rest[method];
    throw new Error('rate limited');
  }) as Rpc;

describe('reading a coin', () => {
  it('derives known program addresses', () => {
    // pump.fun's global account and Meteora DBC's pool authority
    expect(findPda([utf8('global')], PROGRAMS.pump)).toBe('4wTV1YmiEkRvAtNtsSGPtUrqRYQMe5SKy2uB4Jjaxnjf');
    expect(findPda([utf8('pool_authority')], PROGRAMS.meteoraDbc)).toBe('FhVo3mqL8PW5pH5U2CN4XE33DokiyZnUwuGpH2hmHLuM');
  });
  it('reads a Token-2022 coin on a pump.fun curve', async () => {
    const r = await readCoin(fake([raw(PROGRAMS.token2022, mint2022(metaExt)), null, raw(PROGRAMS.pump, pumpCurve(owner))]), mint);
    if (r.kind !== 'found') throw new Error('missing');
    expect(r.coin).toMatchObject({ name: 'Test Coin', ticker: 'TEST', creator: owner, venue: 'pump.fun', decimals: 6 });
    const m = curveMarket(r.coin)!;
    expect(m.liquiditySol).toBe(2.5);
    expect(m.marketCapSol).toBeCloseTo(27.96, 1);
  });
  it('does not trust a curve or metadata owned by another program', async () => {
    const r = await readCoin(
      fake([raw(PROGRAMS.token, Uint8Array.from(mintBase())), raw(PROGRAMS.token, new Uint8Array(200).fill(4)), raw(PROGRAMS.token, pumpCurve(owner))], { getProgramAccounts: [] }),
      mint,
    );
    if (r.kind !== 'found') throw new Error('missing');
    expect(r.coin.creator).toBeUndefined();
    expect(r.coin.name).toBeUndefined();
  });
  it('keeps going when the pool lookup is refused', async () => {
    const r = await readCoin(fake([raw(PROGRAMS.token2022, mint2022(metaExt)), null, null]), mint);
    if (r.kind !== 'found') throw new Error('missing');
    expect(r.coin.name).toBe('Test Coin');
    expect(r.coin.creatorProblem).toMatch(/rate limited/);
  });
  it('marks a program account in the creator slot', async () => {
    const pda = findPda([utf8('x')], PROGRAMS.pump);
    const r = await readCoin(fake([raw(PROGRAMS.token2022, mint2022(metaExt)), null, raw(PROGRAMS.pump, pumpCurve(pda))]), mint);
    if (r.kind !== 'found') throw new Error('missing');
    expect(r.coin).toMatchObject({ creator: pda, creatorIsProgram: true });
  });
  it('a wallet or an empty address is not a coin', async () => {
    expect(await readCoin(fake([null, null, null]), mint)).toEqual({ kind: 'missing' });
    expect(await readCoin(fake([raw('11111111111111111111111111111111', new Uint8Array()), null, null]), mint)).toEqual({ kind: 'missing' });
  });
  it('survives truncated metadata', async () => {
    const r = await readCoin(fake([raw(PROGRAMS.token2022, mint2022([...tlv(18, [...ZERO, ...fromBase58(mint)]), ...tlv(19, [1, 2, 3])])), null, raw(PROGRAMS.pump, pumpCurve(owner))]), mint);
    if (r.kind !== 'found') throw new Error('missing');
    expect(r.coin.metadataProblem).toMatch(/could not be read/);
  });
});

describe('risk flags', () => {
  const level = (flags: ReturnType<typeof riskFlags>, id: string) => flags.find((f) => f.id === id)!.level;
  it('unknown is never ok', () => {
    expect(riskFlags(undefined, undefined, undefined).every((f) => f.level === 'not-checked')).toBe(true);
  });
  it('flags authorities and dangerous token rules', () => {
    const coin = parseMint(mint, { owner: PROGRAMS.token2022, data: mint2022(tlv(12, [...fromBase58(owner)]), true) })!;
    const flags = riskFlags(coin, { source: 'DexScreener', liquidityUsd: 500 }, { top10Share: 0.6, largestShare: 0.2 });
    for (const id of ['mint-authority', 'token-rules', 'liquidity', 'top-holders']) expect(level(flags, id)).toBe('high');
    expect(level(flags, 'freeze-authority')).toBe('ok');
  });
  it('clean coin', () => {
    const flags = riskFlags(coinFor(mint), { source: 'DexScreener', liquidityUsd: 50_000 }, { top10Share: 0.1, largestShare: 0.02 });
    expect(flags.every((f) => f.level === 'ok')).toBe(true);
  });
});
