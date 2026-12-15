import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BlobStore, BlobLedger, blobRootKey, rebase } from '../blobstore.js';
import { Altar } from '../public/lib/altar.js';
import { SimLightning } from '../public/lib/l402.js';

// In-memory stand-in for @vercel/blob with the semantics the store relies on.
class PreconditionFailed extends Error {}
function fakeBlob() {
  const m = new Map();
  let n = 0;
  return {
    m,
    async put(path, body, o) {
      const cur = m.get(path);
      if (o.allowOverwrite === false && cur) throw new Error('This blob already exists');
      if (o.ifMatch && cur?.etag !== o.ifMatch) throw new PreconditionFailed('precondition failed');
      const etag = `"e${++n}"`;
      m.set(path, { body: String(body), etag });
      return { etag, pathname: path };
    },
    async get(path, o) {
      const cur = m.get(path);
      if (!cur) return null;
      if (o.ifNoneMatch === cur.etag) return { statusCode: 304, stream: null, blob: { etag: cur.etag } };
      return { statusCode: 200, stream: new Response(cur.body).body, blob: { etag: cur.etag } };
    },
    async head(path) { if (!m.has(path)) throw new Error('not found'); return { etag: m.get(path).etag }; },
  };
}

test('ledger: each slot can be claimed once, across instances', async () => {
  const b = fakeBlob();
  const a1 = new BlobLedger(b), a2 = new BlobLedger(b);
  const got = await Promise.all([a1.claim('l402/h', 2), a2.claim('l402/h', 2), a1.claim('l402/h', 2)]);
  assert.deepEqual(got.sort(), [-1, 0, 1]);
  assert.equal(await a1.once('spell/X', 'tx1'), 'tx1');
  assert.equal(await a2.once('spell/X', 'tx2'), 'tx1');
});

test('root key is created once and then shared', async () => {
  const b = fakeBlob();
  const [k1, k2] = await Promise.all([blobRootKey(b, {}), blobRootKey(b, {})]);
  assert.match(k1, /^[0-9a-f]{64}$/);
  assert.equal(k1, k2);
  assert.equal(await blobRootKey(b, { SIGIL_ROOT_KEY: 'env' }), 'env');
});

test('two instances paying for calls: no lost counters, no double spend', async () => {
  const b = fakeBlob();
  const lightning = new SimLightning();
  const make = async () => {
    const store = new BlobStore(b);
    const altar = new Altar({ rootKey: 'r'.repeat(64), lightning, store, ledger: new BlobLedger(b) });
    store.onRebase = (s) => altar.restore(s);
    const snap = await store.load();
    if (snap) altar.restore(snap);
    return { altar, store };
  };
  const one = await make();
  await one.altar.etch({ rune: 'SHARED•STATE•RUNE', school: 'omen', price: 10 });
  await one.altar.persist();
  const two = await make();
  assert.equal(two.altar.spells.size, 1);

  // Each instance sells one call; both write the snapshot from stale bases.
  const buy = async ({ altar }) => {
    const w = await (await altar.handle(new Request('http://a/s/SHAREDSTATERUNE'))).json();
    const { preimage } = await lightning.pay(w.pay.invoice);
    return { auth: `L402 ${w.pay.macaroon}:${preimage}` };
  };
  const [t1, t2] = [await buy(one), await buy(two)];
  const call = (inst, t) => inst.altar.handle(new Request('http://a/s/SHAREDSTATERUNE?q=x', { headers: { authorization: t.auth } }));
  const [r1, r2] = await Promise.all([call(one, t1), call(two, t2)]);
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  // Replaying token 1 on the other instance fails: the ledger saw it.
  assert.equal((await call(two, t1)).status, 401);

  const fresh = await make();
  const s = fresh.altar.spells.get('SHAREDSTATERUNE');
  assert.equal(s.calls, 2);
  assert.equal(s.revenue.etcher + s.revenue.hoard + s.revenue.altar, 20);
  assert.equal(fresh.altar.echoes.length, 2);
});

test('rebase adds counter deltas and keeps new spells from both sides', () => {
  const spell = (name, calls) => ({ name, calls, freeCalls: 0, revenue: { etcher: calls, hoard: 0, altar: 0 }, minted: 0n });
  const base = { spells: [spell('A', 1)], echoes: [] };
  const local = { spells: [spell('A', 3), spell('B', 0)], echoes: [{ at: 2, rune: 'A', via: 'l402' }] };
  const remote = { spells: [spell('A', 5), spell('C', 0)], echoes: [{ at: 1, rune: 'A', via: 'l402' }] };
  const out = rebase(base, local, remote);
  assert.equal(out.spells.find((s) => s.name === 'A').calls, 7);
  assert.deepEqual(out.spells.map((s) => s.name).sort(), ['A', 'B', 'C']);
  assert.equal(out.echoes.length, 2);
});
