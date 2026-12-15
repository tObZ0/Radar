import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import * as bitcoin from 'bitcoinjs-lib';
import { blueprint, Altar } from '../public/lib/altar.js';
import { toHex } from '../public/lib/runes.js';
import { plan, buildReveal, buildRecovery, ECPair, NETWORKS } from '../reveal.js';
import { ChainBinder, readEnvelope } from '../chainbind.js';
import { NoLightning } from '../lightning.js';

const net = NETWORKS.regtest.net;
const DEST = bitcoin.payments.p2tr({ internalPubkey: ECPair.makeRandom().publicKey.slice(1, 33), network: net }).address;
const SPELL = { rune: 'WHISPERING•TIDES', symbol: 'ᚹ', school: 'scry', feed: 'fees', price: 21, tide: true, premine: '100' };

// A tiny chain: txs by id with the height they confirmed at (null = mempool).
const txs = new Map();
const blocks = new Map();
function confirm(tx, height) {
  const id = tx.getId();
  txs.set(id, { hex: tx.toHex(), height });
  if (height !== null) {
    const hash = height.toString(16).padStart(64, '0');
    if (!blocks.has(hash)) blocks.set(hash, ['cb'.repeat(32)]); // coinbase first
    blocks.get(hash).push(id);
  }
  return id;
}
const server = http.createServer((req, res) => {
  let m;
  const send = (code, body) => { res.writeHead(code, { 'content-type': typeof body === 'string' ? 'text/plain' : 'application/json' }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
  if ((m = /^\/tx\/([0-9a-f]{64})\/hex$/.exec(req.url))) return txs.has(m[1]) ? send(200, txs.get(m[1]).hex) : send(404, 'Transaction not found');
  if ((m = /^\/tx\/([0-9a-f]{64})\/status$/.exec(req.url))) {
    const t = txs.get(m[1]);
    if (!t) return send(404, 'Transaction not found');
    return send(200, t.height === null ? { confirmed: false } : { confirmed: true, block_height: t.height, block_hash: t.height.toString(16).padStart(64, '0') });
  }
  if ((m = /^\/block\/([0-9a-f]{64})\/txids$/.exec(req.url))) return send(200, blocks.get(m[1]) ?? []);
  send(404, 'nope');
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const api = `http://127.0.0.1:${server.address().port}`;
after(() => server.close());

// Commit at `commitHeight`, reveal at `revealHeight`; returns the reveal txid.
function etchOnChain(spell, commitHeight, revealHeight, tweak) {
  const bp = blueprint(spell, revealHeight ?? 980000);
  const p = plan({ blueprint: bp, destination: DEST, feeRate: 2, network: 'regtest' });
  tweak?.(p);
  const funding = new bitcoin.Transaction();
  funding.addInput(Buffer.alloc(32, 7), 0);
  funding.addOutput(bitcoin.address.toOutputScript(p.commitAddress, net), BigInt(p.commitAmount));
  const commitId = confirm(funding, commitHeight);
  const r = buildReveal(p, { txid: commitId, vout: 0, value: p.commitAmount });
  return { txid: confirm(r.tx, revealHeight), p, commitId };
}

const binder = new ChainBinder({ network: 'regtest', api });

test('a real reveal binds: config read back from the witness, rune id from the block', async () => {
  const { txid } = etchOnChain(SPELL, 979990, 980000);
  const r = await binder.inspect(txid);
  assert.equal(r.fields.name, 'WHISPERINGTIDES');
  assert.equal(r.fields.price, 21);
  assert.equal(r.fields.feed, 'fees');
  assert.equal(r.fields.premine, 100n);
  assert.equal(r.etcher, DEST);
  assert.match(r.id, /^980000:\d+$/);
  assert.equal(r.manifest.p, 'sigil');

  const altar = new Altar({ rootKey: 'k'.repeat(64), sim: false, binder, network: 'regtest', lightning: new NoLightning(), holders: null });
  const res = await altar.handle(new Request('http://a/api/bind', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ txid }) }));
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.spell.rune, 'WHISPERING•TIDES');
  assert.equal(body.spell.txid, txid);
  assert.equal(body.etcher, DEST);
  // Binding the same reveal twice is harmless.
  const again = await (await altar.handle(new Request('http://a/api/bind', { method: 'POST', body: JSON.stringify({ txid }) }))).json();
  assert.equal(again.already, true);
  // Off-chain etching is off on a chain altar.
  const etch = await altar.handle(new Request('http://a/api/etch', { method: 'POST', body: JSON.stringify(SPELL) }));
  assert.equal(etch.status, 405);
  // No Lightning node: paid calls are refused, not faked.
  const call = await altar.handle(new Request(`http://a/s/WHISPERINGTIDES`));
  assert.equal(call.status, 503);
  assert.equal((await call.json()).error, 'billing_offline');
  const st = await (await altar.handle(new Request('http://a/api/state'))).json();
  assert.equal(st.bindByTx, true);
  assert.equal(st.lightning.billing, false);
});

test('an oracle spell on a real altar without a model is paused, not sold', async () => {
  const { txid } = etchOnChain({ ...SPELL, rune: 'QUIET•ORACLE•STONE', school: 'oracle', prompt: 'Speak.' }, 979990, 980000);
  const altar = new Altar({ rootKey: 'k'.repeat(64), sim: false, binder, network: 'regtest', lightning: new NoLightning(), holders: null });
  await altar.bind(txid);
  const res = await altar.handle(new Request('http://a/s/QUIETORACLESTONE'));
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, 'oracle_offline');
});

test('refusals: commit too young, unconfirmed, tampered runestone, key-path spend, bad txid', async () => {
  const young = etchOnChain({ ...SPELL, rune: 'YOUNG•COMMIT•RUNE' }, 979996, 980000);
  await assert.rejects(binder.inspect(young.txid), /5 confirmations/);

  const pending = etchOnChain({ ...SPELL, rune: 'PENDING•REVEAL•RUNE' }, 979990, null);
  await assert.rejects(binder.inspect(pending.txid), (e) => e.status === 409);

  // Swap in a runestone for another name: the manifest and commitment no longer match it.
  const other = blueprint({ ...SPELL, rune: 'SOMEONE•ELSES•RUNE' }, 980000);
  const tampered = etchOnChain({ ...SPELL, rune: 'TAMPERED•STONE•RUNE' }, 979990, 980000, (p) => { p.runestone = toHex(other.script); });
  await assert.rejects(binder.inspect(tampered.txid), /manifest names TAMPERED•STONE•RUNE but the runestone etches SOMEONEELSESRUNE/);
  // Terms come from the runestone itself, so a different cap is simply what was etched.
  const capped = blueprint({ ...SPELL, rune: 'CAPPED•STONE•RUNE', cap: '5' }, 980000);
  const c = etchOnChain({ ...SPELL, rune: 'CAPPED•STONE•RUNE' }, 979990, 980000, (p) => { p.runestone = toHex(capped.script); });
  assert.equal((await binder.inspect(c.txid)).fields.cap, 5n);

  // A key-path sweep of a commit carries no inscription.
  const sw = etchOnChain({ ...SPELL, rune: 'SWEPT•COMMIT•RUNE' }, 979990, null);
  const rec = buildRecovery(sw.p, { txid: sw.commitId, vout: 0, value: sw.p.commitAmount }, DEST, 2);
  const recTx = bitcoin.Transaction.fromHex(rec.hex);
  const ret = bitcoin.Transaction.fromHex(txs.get(sw.txid).hex).outs[1];
  recTx.addOutput(ret.script, 0n); // give it a runestone so the witness check is what fails
  const recId = confirm(recTx, 980001);
  await assert.rejects(binder.inspect(recId), /script-path/);

  await assert.rejects(binder.inspect('zz'), (e) => e.status === 400);
  await assert.rejects(binder.inspect('ab'.repeat(32)), (e) => e.status === 404);
});

test('envelope reader finds metaprotocol, rune commitment and body', () => {
  const bp = blueprint(SPELL, 980000);
  const env = readEnvelope(Uint8Array.from([0x20, ...new Uint8Array(32), 0xac, ...bp.envelope]));
  assert.equal(new TextDecoder().decode(env.tags.get(7)[0]), 'sigil');
  assert.equal(toHex(env.tags.get(13)[0]), toHex(bp.commitment));
  assert.deepEqual(JSON.parse(new TextDecoder().decode(env.body)), bp.manifest);
});
