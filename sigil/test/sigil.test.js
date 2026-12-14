import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../public/lib/runes.js';
import { Altar, SimChain } from '../public/lib/altar.js';

test('rune names match ord', () => {
  assert.equal(R.runeToBigInt('A'), 0n);
  assert.equal(R.runeToBigInt('Z'), 25n);
  assert.equal(R.runeToBigInt('AA'), 26n);
  assert.equal(R.runeToBigInt('UNCOMMONGOODS'), 2055900680524219742n);
  for (const n of ['A', 'ZZ', 'SIGIL', 'UNCOMMONGOODS']) assert.equal(R.bigIntToRune(R.runeToBigInt(n)), n);
  assert.deepEqual(R.parseSpaced('uncommon•goods'), { name: 'UNCOMMONGOODS', spacers: 128 });
  assert.throws(() => R.parseSpaced('•AB'));
  assert.throws(() => R.parseSpaced('AB•'));
  assert.throws(() => R.parseSpaced('A••B'));
});

test('varints round-trip, including u128 max', () => {
  for (const v of [0n, 127n, 128n, 300n, R.U128_MAX]) assert.equal(R.decodeVarint(R.encodeVarint(v))[0], v);
  assert.deepEqual(R.encodeVarint(300n), [0xac, 0x02]);
});

test('runestone enciphers and deciphers an etching', () => {
  const p = R.encipher({ name: 'SIGILSTONE', spacers: 16, symbol: 'ᛟ', divisibility: 2, premine: 5n, terms: { amount: 100n, cap: 10n, height: [900000n, 950000n] } });
  const script = R.runestoneScript(p);
  assert.equal(script[0], 0x6a); assert.equal(script[1], 0x5d);
  const d = R.decipher(script).etching;
  assert.equal(d.name, 'SIGILSTONE'); assert.equal(d.spacers, 16); assert.equal(d.symbol, 'ᛟ');
  assert.equal(d.divisibility, 2); assert.equal(d.premine, 5n);
  assert.equal(d.terms.amount, 100n); assert.equal(d.terms.cap, 10n); assert.deepEqual(d.terms.height, [900000n, 950000n]);
});

test('name unlock schedule and commitment', () => {
  assert.equal(R.minimumLength(839999), 13);
  assert.equal(R.minimumLength(840000 + 17500), 12);
  assert.equal(R.minimumLength(2_000_000), 1);
  assert.equal(R.toHex(R.commitment('AA')), '1a');
});

const ask = (altar, path, init = {}) => altar.handle(new Request(`http://altar${path}`, init));
const post = (b, headers = {}) => ({ method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(b) });

test('etch -> 402 -> pay -> call -> spent; holders cast free once per block', async () => {
  const altar = new Altar({ rootKey: 'k', chain: new SimChain(980000) });
  const etched = await (await ask(altar, '/api/etch', post({ rune: 'TEST•OMENS', school: 'omen', price: 7, amount: '10', manaPer: '10' }))).json();
  assert.equal(etched.runestone.decoded.etching.name, 'TESTOMENS');

  const wall = await ask(altar, '/s/TESTOMENS');
  assert.equal(wall.status, 402);
  assert.match(wall.headers.get('www-authenticate'), /^L402 macaroon="/);
  const { pay } = await wall.json();

  const bad = await ask(altar, '/s/TESTOMENS', { headers: { authorization: `L402 ${pay.macaroon}:${'0'.repeat(64)}` } });
  assert.equal(bad.status, 401);

  const { preimage } = await (await ask(altar, '/api/pay', post({ invoice: pay.invoice }))).json();
  const auth = { authorization: `L402 ${pay.macaroon}:${preimage}` };
  const ok = await ask(altar, '/s/TESTOMENS?q=hi', { headers: auth });
  assert.equal(ok.status, 200);
  assert.ok((await ok.json()).result.d20 >= 1);
  assert.equal((await ask(altar, '/s/TESTOMENS', { headers: auth })).status, 401);
  assert.deepEqual(altar.spells.get('TESTOMENS').revenue, { etcher: 6, hoard: 1, altar: 0 });

  await ask(altar, '/api/mint', post({ rune: 'TEST•OMENS', address: 'bc1qholderaddress00' }));
  const holder = { authorization: 'Rune bc1qholderaddress00', 'x-rune-signature': 'sim' };
  assert.equal((await ask(altar, '/s/TESTOMENS', { headers: holder })).status, 200);
  assert.equal((await ask(altar, '/s/TESTOMENS', { headers: holder })).status, 402);
  await ask(altar, '/api/mine', { method: 'POST' });
  assert.equal((await ask(altar, '/s/TESTOMENS', { headers: holder })).status, 200);
});

test('short names are refused before they unlock', async () => {
  const altar = new Altar({ rootKey: 'k', chain: new SimChain(980000) });
  const r = await ask(altar, '/api/etch', post({ rune: 'RUNE', school: 'omen' }));
  assert.equal(r.status, 400);
});

test('MCP lists spells as tools and relays the 402', async () => {
  const altar = new Altar({ rootKey: 'k', chain: new SimChain(980000) });
  await altar.etch({ rune: 'FEE•WHISPERS', school: 'scry', feed: 'fees', price: 2 });
  const rpc = (method, params) => ask(altar, '/mcp', post({ jsonrpc: '2.0', id: 1, method, params })).then((r) => r.json());
  assert.equal((await rpc('tools/list')).result.tools[0].name, 'feewhispers');
  const call = await rpc('tools/call', { name: 'feewhispers', arguments: {} });
  assert.equal(call.result.isError, true);
  assert.ok(call.result._meta.l402.invoice.startsWith('lnsim'));
});
