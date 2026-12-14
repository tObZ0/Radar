import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileStore, encode, decode } from '../store.js';
import { Altar, SimChain } from '../public/lib/altar.js';
import { SimLightning } from '../public/lib/l402.js';

const ask = (altar, path, init = {}) => altar.handle(new Request(`http://altar${path}`, init));
const post = (b) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });

test('bigints survive the round trip', () => {
  const v = { a: 2n ** 127n, b: [1n, 'x'], c: { $big: 'not', other: 1 } };
  assert.deepEqual(decode(encode(v)), v);
});

test('a spent token stays spent across a restart', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sigil-'));
  const file = join(dir, 'altar.json');
  const lightning = new SimLightning();
  const boot = async () => {
    const altar = new Altar({ rootKey: 'k', lightning, chain: new SimChain(980000), store: new FileStore(file) });
    altar.restore(await altar.store.load());
    return altar;
  };

  const a1 = await boot();
  await ask(a1, '/api/etch', post({ rune: 'KEPT•OMENS', school: 'omen', price: 5 }));
  const { pay } = await (await ask(a1, '/s/KEPTOMENS')).json();
  const { preimage } = await lightning.pay(pay.invoice);
  const auth = { authorization: `L402 ${pay.macaroon}:${preimage}` };
  assert.equal((await ask(a1, '/s/KEPTOMENS', { headers: auth })).status, 200);

  const a2 = await boot(); // "restart": new process state, same file and key
  assert.equal(a2.spells.get('KEPTOMENS').calls, 1);
  assert.equal(a2.spells.get('KEPTOMENS').revenue.etcher, 5);
  assert.equal((await ask(a2, '/s/KEPTOMENS', { headers: auth })).status, 401, 'replay after restart must fail');
  assert.equal(typeof a2.spells.get('KEPTOMENS').cap, 'bigint');

  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual((await readdir(dir)).filter((f) => f.endsWith('.tmp')), []);
});

test('holder mana and balances persist; expired tokens are pruned', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sigil-'));
  const store = new FileStore(join(dir, 'altar.json'));
  const altar = new Altar({ rootKey: 'k', chain: new SimChain(980000), store });
  await ask(altar, '/api/etch', post({ rune: 'MANA•OMENS', school: 'omen', amount: '10', manaPer: '10' }));
  await ask(altar, '/api/mint', post({ rune: 'MANAOMENS', address: 'bc1qholderaddress11' }));
  const holder = { authorization: 'Rune bc1qholderaddress11', 'x-rune-signature': 'sim' };
  assert.equal((await ask(altar, '/s/MANAOMENS', { headers: holder })).status, 200);
  altar.tokens.set('f'.repeat(64), { uses: 1, expires: Date.now() - 1 });
  await altar.persist();

  const again = new Altar({ rootKey: 'k', chain: new SimChain(980000), store });
  again.restore(await store.load());
  assert.equal(again.balance('MANAOMENS', 'bc1qholderaddress11'), 10n);
  assert.equal((await ask(again, '/s/MANAOMENS', { headers: holder })).status, 402, 'mana already used this block');
  assert.equal(again.tokens.has('f'.repeat(64)), false);
});

test('concurrent saves never corrupt the file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sigil-'));
  const store = new FileStore(join(dir, 's.json'));
  await Promise.all(Array.from({ length: 50 }, (_, i) => store.save({ i, pad: 'x'.repeat(i * 100) })));
  assert.equal(JSON.parse(await readFile(store.path, 'utf8')).i, 49);
});
