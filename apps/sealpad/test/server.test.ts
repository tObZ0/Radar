import { callSolana } from '@/server/rpc';
import { Limiter, visitor } from '@/server/limit';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { decodeBundle, encodeBundle } from '@sealpad/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { store } from '@/server/store';
import { GET as getMeta } from '@/app/api/metadata/[id]/route';
import { POST as postMeta } from '@/app/api/metadata/route';
import { GET, PUT } from '@/app/api/records/[network]/[mint]/route';
import { POST as rpc } from '@/app/api/rpc/[network]/route';
import { GET as coins } from '@/app/api/coins/[network]/route';

const fixture = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
const text = fixture('pump.bundle.json');
const good = decodeBundle(text);
const mint = good.mint!;
const accounts = JSON.parse(fixture('pump.accounts.json'));

let down = false;
const sent: string[] = [];
beforeEach(async () => {
  down = false;
  sent.length = 0;
  process.env.SEALPAD_DATA_DIR = mkdtempSync(path.join(tmpdir(), 'sealpad-'));
  delete (globalThis as { sealpadStore?: unknown }).sealpadStore;
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    if (down) throw new Error('connect https://secret-key.example failed');
    const { method, params } = JSON.parse(init.body as string);
    sent.push(method);
    if (method === 'getMultipleAccounts')
      return Response.json({ result: { value: params[0].map((k: string) => accounts[k] ?? null) } });
    if (method === 'getProgramAccounts') return Response.json({ result: [] });
    return Response.json({ error: { message: 'Too many requests' } });
  });
});
afterEach(() => vi.unstubAllGlobals());

const ctx = (m = mint, network = 'devnet') => ({ params: Promise.resolve({ network, mint: m }) });
const put = (body: string, m = mint) =>
  PUT(new Request('http://x/', { method: 'PUT', body }), ctx(m));
const get = (m = mint) => GET(new Request('http://x/'), ctx(m));
const without = (k: string) => JSON.stringify({ ...JSON.parse(text), [k]: undefined });

describe('publishing a record', () => {
  it('stores a genuine one and serves the same bytes back', async () => {
    expect((await get()).status).toBe(404);
    expect((await put(text)).status).toBe(201);
    const res = await get();
    const saved = decodeBundle(await res.text());
    expect(saved.record).toEqual(good.record);
    expect(saved.signature).toEqual(good.signature);
    expect((await put(text)).status).toBe(200);
  });
  it('refuses one that fails a check, or belongs to another coin', async () => {
    const sig = good.signature.slice();
    sig[9]! ^= 1;
    expect((await put(encodeBundle({ ...good, signature: sig }))).status).toBe(422);
    expect((await put(text, 'So11111111111111111111111111111111111111112')).status).toBe(422);
    expect((await put('{}')).status).toBe(400);
    expect((await put('x'.repeat(50_000))).status).toBe(400);
    expect((await put(text, '../../etc/passwd')).status).toBe(400);
    expect((await get()).status).toBe(404);
  });
  it('waits for Solana rather than publishing unchecked, and does not leak the endpoint', async () => {
    down = true;
    const res = await put(text);
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain('secret-key');
  });
  it('refuses one the creator wallet did not vouch for', async () => {
    expect((await put(without('walletSignature'))).status).toBe(422);
  });
  it('refuses when Solana does not show the creator, and never replaces a published record', async () => {
    const curve = Object.keys(accounts).find((k) => k !== mint)!;
    const saved = accounts[curve];
    accounts[curve] = null;
    const res = await put(text);
    accounts[curve] = saved;
    expect(res.status).toBe(422);
    expect((await put(text)).status).toBe(201);
    const first = await store().getRecord('devnet', mint);
    await store().putRecord('devnet', mint, encodeBundle({ ...good, signature: good.signature.map((b) => b ^ 1) }));
    expect((await put(text)).status).toBe(409);
    await store().putRecord('devnet', mint, first!);
  });
});

describe('token metadata', () => {
  const post = (body: unknown) => postMeta(new Request('http://x/', { method: 'POST', body: JSON.stringify(body) }));
  it('is addressed by its hash and names the record', async () => {
    const { uri } = await (await post({ bundle: JSON.parse(text), description: 'd', image: 'https://a.b/c.png' })).json();
    const id = uri.split('/').pop();
    const body = await (await getMeta(new Request('http://x/'), { params: Promise.resolve({ id }) })).text();
    expect(createHash('sha256').update(body).digest('hex')).toBe(id);
    expect(JSON.parse(body).sealpad.recordSha256).toBe(createHash('sha256').update(good.record).digest('hex'));
  });
  it('needs a sealed record and a safe image link', async () => {
    expect((await post({})).status).toBe(400);
    expect((await post({ bundle: JSON.parse(text), image: 'javascript:alert(1)' })).status).toBe(400);
    expect((await post({ bundle: { ...JSON.parse(text), signature: 'AAAA' } })).status).toBe(422);
  });
});

describe('RPC relay', () => {
  const call = (body: unknown, network = 'devnet') =>
    rpc(new Request('http://x/', { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ network }) }).then((r) => r.json());
  it('passes only what the site needs', async () => {
    for (const body of [
      { method: 'requestAirdrop' },
      { method: 'getProgramAccounts', params: ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'] },
      [{ method: 'getAccountInfo' }],
    ])
      expect((await call(body)).error.message).toMatch(/not available/);
    expect((await call({ method: 'sendTransaction', params: ['x'] }, 'mainnet')).error.message).toMatch(/turned off/);
    expect(sent).toEqual([]);
    await call({ method: 'getBlockHeight' });
    expect(sent).toEqual(['getBlockHeight']);
  });
});

describe('screener', () => {
  it('lists sealed coins with their status; unread holders stay not checked', async () => {
    await put(text);
    const { coins: list } = await (await coins(new Request('http://x/'), { params: Promise.resolve({ network: 'devnet' }) })).json();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ mint, seal: 'valid', venue: 'pump.fun' });
    const level = (id: string) => list[0].flags.find((f: { id: string }) => f.id === id).level;
    expect(level('mint-authority')).toBe('ok');
    expect(level('top-holders')).toBe('not-checked');
  });
});

describe.runIf(process.env.SEALPAD_TEST_DATABASE_URL)('Postgres store', () => {
  it('behaves like the file store', async () => {
    process.env.SEALPAD_DATABASE_URL = process.env.SEALPAD_TEST_DATABASE_URL;
    try {
      const s = store();
      const m = `test-${Date.now()}`;
      expect(await s.getRecord('devnet', m)).toBeUndefined();
      await s.putRecord('devnet', m, 'one');
      await s.putRecord('devnet', m, 'two');
      expect(await s.getRecord('devnet', m)).toBe('two');
      expect(await s.getRecord('mainnet', m)).toBeUndefined();
      expect((await s.listRecords('devnet', 1))[0]).toEqual({ mint: m, bundle: 'two' });
      await s.putMetadata(m, '{}');
      await s.putMetadata(m, 'changed');
      expect(await s.getMetadata(m)).toBe('{}');
    } finally {
      delete process.env.SEALPAD_DATABASE_URL;
    }
  });
});

describe('rate limits', () => {
  it('stops a visitor at the limit, and only that visitor, until the window ends', () => {
    const l = new Limiter(2, 1000);
    expect([l.take('a', 0), l.take('a', 1), l.take('a', 2), l.take('b', 2), l.take('a', 1000)]).toEqual([0, 0, 1, 0, 0]);
  });
  it('counts an IPv6 network as one visitor', () => {
    expect(visitor('2001:db8:1:2:3:4:5:6')).toBe(visitor('2001:db8:1:2:9::1'));
    expect(visitor('1.2.3.4')).toBe('1.2.3.4');
  });
});

describe('Solana endpoints', () => {
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  const run = async (...answers: (Response | Error)[]) => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      const a = answers.shift()!;
      if (a instanceof Error) throw a;
      return a;
    });
    const out = await callSolana(['https://a', 'https://b'], 'getBalance', []).catch((e: Error) => e.message);
    const calls = spy.mock.calls.length;
    spy.mockRestore();
    return { out, calls };
  };
  const ok = { result: 1 };
  it('moves on when an endpoint is busy, blocks the call or does not answer', async () => {
    for (const first of [answer(429, { error: { code: 429 } }), answer(200, { error: { code: -32602, message: 'Request blocked' } }), new Error('down')])
      expect(await run(first, answer(200, ok))).toEqual({ out: { status: 200, text: JSON.stringify(ok) }, calls: 2 });
  });
  it('does not retry a real answer, and reports when none answers', async () => {
    const rejected = { error: { code: -32002, message: 'Transaction simulation failed' } };
    expect(await run(answer(200, rejected))).toEqual({ out: { status: 200, text: JSON.stringify(rejected) }, calls: 1 });
    expect(await run(new Error('x'), new Error('y'))).toEqual({ out: 'Solana could not be reached.', calls: 2 });
  });
});
