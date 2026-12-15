import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as bitcoin from 'bitcoinjs-lib';
import * as ecc from '@bitcoinerlab/secp256k1';
import { blueprint, Altar, SimChain } from '../public/lib/altar.js';
import { toHex, fromHex, decipher } from '../public/lib/runes.js';
import { plan, buildReveal, buildRecovery, checkReveal, commitOutput, rawPushes as raw, ECPair, NETWORKS } from '../reveal.js';
const rawPushes = (s) => raw(s).map((d) => Buffer.from(d));

const run = promisify(execFile);
const net = NETWORKS.regtest.net;
const DEST = bitcoin.payments.p2tr({ internalPubkey: ECPair.makeRandom().publicKey.slice(1, 33), network: net }).address;
const SPELL = { rune: 'WHISPERING•TIDES', symbol: 'ᚹ', school: 'oracle', prompt: 'Speak of tides.', price: 21, premine: '100' };
const bp = blueprint(SPELL, 980000);

function tapLeafHash(script) {
  const len = script.length < 0xfd ? [script.length] : [0xfd, script.length & 0xff, script.length >> 8];
  return bitcoin.crypto.taggedHash('TapLeaf', Uint8Array.from([0xc0, ...len, ...script]));
}

test('plan + reveal: signature, commitment push, runestone and manifest all check out', () => {
  const p = plan({ blueprint: bp, destination: DEST, feeRate: 3, network: 'regtest' });
  assert.equal(p.commitAmount, 10_000 + p.revealFee);
  const utxo = { txid: 'ab'.repeat(32), vout: 1, value: p.commitAmount };
  const r = buildReveal(p, utxo);
  assert.equal(r.fee, p.revealFee, 'reveal pays exactly the planned fee');
  assert.equal(r.outValue, 10_000);

  const tx = bitcoin.Transaction.fromHex(r.hex);
  const [sig, leaf, control] = tx.ins[0].witness;
  assert.equal(toHex(leaf), p.leaf);

  // Independent BIP-341 script-path check: sighash over the commit prevout, Schnorr against the leaf key.
  const prev = commitOutput(ECPair.fromWIF(p.wif, net).publicKey, leaf, net).script;
  const hash = tx.hashForWitnessV1(0, [prev], [BigInt(utxo.value)], bitcoin.Transaction.SIGHASH_DEFAULT, tapLeafHash(leaf));
  assert.ok(ecc.verifySchnorr(hash, leaf.slice(1, 33), sig));
  assert.equal(control.length, 33);

  // Envelope: OP_FALSE OP_IF "ord", content type, metaprotocol, tag 13 = commitment, body = manifest JSON.
  const pushes = rawPushes(leaf);
  assert.equal(pushes[0].length, 32, 'leaf key push');
  assert.equal(pushes[2].toString(), 'ord'); // pushes[1] is OP_FALSE's empty push
  const t13 = pushes.findIndex((d) => d.length === 1 && d[0] === 13);
  assert.equal(pushes[t13 + 1].toString('hex'), toHex(bp.commitment));
  const body = Buffer.concat(pushes.slice(t13 + 2)).toString();
  assert.deepEqual(JSON.parse(body), bp.manifest);

  // Outputs: destination first, then exactly one runestone that etches the rune.
  assert.equal(bitcoin.address.fromOutputScript(tx.outs[0].script, net), DEST);
  const e = decipher(tx.outs[1].script).etching;
  assert.equal(e.name, 'WHISPERINGTIDES');
  assert.equal(e.premine, 100n);
  assert.deepEqual(e.terms.offset, [0n, 52560n]);

  const check = checkReveal(r.hex, { commitment: p.commitment, name: 'WHISPERINGTIDES', prevoutScript: prev });
  assert.deepEqual(check.problems, []);
});

test('overfunded commit keeps the extra at the destination; underfunded is refused', () => {
  const p = plan({ blueprint: bp, destination: DEST, feeRate: 2, network: 'regtest' });
  const r = buildReveal(p, { txid: 'cd'.repeat(32), vout: 0, value: p.commitAmount + 5000 });
  assert.equal(r.outValue, 15_000);
  assert.throws(() => buildReveal(p, { txid: 'cd'.repeat(32), vout: 0, value: 600 }), /fee alone/);
});

test('self-check catches a reveal that would not etch', () => {
  const p = plan({ blueprint: bp, destination: DEST, feeRate: 2, network: 'regtest' });
  const r = buildReveal(p, { txid: 'ef'.repeat(32), vout: 0, value: p.commitAmount });
  const wrong = checkReveal(r.hex, { commitment: 'ffff', name: 'OTHERRUNE' });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.problems.length, 2);
});

test('recovery sweeps the commit by key path with a valid signature', () => {
  const p = plan({ blueprint: bp, destination: DEST, feeRate: 2, network: 'regtest' });
  const utxo = { txid: '12'.repeat(32), vout: 0, value: p.commitAmount };
  const r = buildRecovery(p, utxo, DEST, 2);
  const tx = bitcoin.Transaction.fromHex(r.hex);
  assert.equal(tx.ins[0].witness.length, 1, 'key path: signature only');
  const prev = commitOutput(ECPair.fromWIF(p.wif, net).publicKey, fromHex(p.leaf), net).script;
  const hash = tx.hashForWitnessV1(0, [prev], [BigInt(utxo.value)], bitcoin.Transaction.SIGHASH_DEFAULT);
  assert.ok(ecc.verifySchnorr(hash, prev.slice(2), tx.ins[0].witness[0]));
});

test('plan refuses a wrong-network destination and unlocked-too-early names', () => {
  assert.throws(() => plan({ blueprint: bp, destination: 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', feeRate: 2, network: 'regtest' }));
  assert.throws(() => blueprint({ ...SPELL, rune: 'TIDE' }, 980000), /names need/);
});

// ---- CLI end to end against a mock mempool API and a live altar ----
const chain = { tip: 980000, utxos: [], broadcasts: [] };
const mempool = http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  const send = (o, type = 'application/json') => { res.writeHead(200, { 'content-type': type }); res.end(typeof o === 'string' ? o : JSON.stringify(o)); };
  if (req.url === '/blocks/tip/height') return send(String(chain.tip), 'text/plain');
  if (req.url === '/v1/fees/recommended') return send({ fastestFee: 9, halfHourFee: 4, hourFee: 2 });
  if (req.url.startsWith('/address/')) return send(chain.utxos);
  if (req.url === '/rune/TAKENNAME') return send({ entry: { block: 840000, divisibility: 0, spaced_rune: 'TAKEN•NAME' }, id: '840000:1' });
  if (req.url.startsWith('/rune/')) { res.writeHead(404).end(); return; }
  if (req.url === '/tx' && req.method === 'POST') { chain.broadcasts.push(body); return send(bitcoin.Transaction.fromHex(body).getId(), 'text/plain'); }
  res.writeHead(404).end();
});
const altar = new Altar({ rootKey: 'k', chain: new SimChain(980010), sim: false, adminToken: 'tok' });
const altarHttp = http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  const r = await altar.handle(new Request(`http://x${req.url}`, { method: req.method, headers: req.headers, body: body || undefined }));
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(await r.text());
});
await new Promise((r) => mempool.listen(0, r));
await new Promise((r) => altarHttp.listen(0, r));
after(() => { mempool.close(); altarHttp.close(); });

test('CLI: plan -> fund -> wait 6 blocks -> reveal --broadcast -> bound on the altar', async () => {
  const data = await mkdtemp(join(tmpdir(), 'sigil-etch-'));
  const env = { ...process.env, SIGIL_DATA_DIR: data };
  const cli = (...a) => run('node', ['etch.js', ...a, '--api', `http://127.0.0.1:${mempool.address().port}`], { env, cwd: new URL('..', import.meta.url).pathname });

  const planned = await cli('plan', '--rune', 'BLOCK•HARVEST', '--school', 'omen', '--price', '5', '--to', DEST, '--network', 'regtest');
  const amount = Number(/Send exactly\s+(\d+) sats/.exec(planned.stdout)[1]);
  const address = /to\s+(bcrt1p\w+)/.exec(planned.stdout)[1];
  const file = join(data, 'etchings', 'BLOCKHARVEST.json');
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  await assert.rejects(cli('plan', '--rune', 'BLOCK•HARVEST', '--school', 'omen', '--to', DEST, '--network', 'regtest'), /already exists/);

  assert.match((await cli('status', '--rune', 'BLOCK•HARVEST')).stdout, /waiting for/);
  const ord = `http://127.0.0.1:${mempool.address().port}`;
  await assert.rejects(cli('plan', '--rune', 'TAKEN•NAME', '--school', 'omen', '--to', DEST, '--network', 'regtest', '--ord', ord), /already etched on chain/);
  chain.utxos = [{ txid: '77'.repeat(32), vout: 0, value: amount, status: { confirmed: true, block_height: chain.tip - 2 } }];
  await assert.rejects(cli('reveal', '--rune', 'BLOCK•HARVEST', '--broadcast'), /3\/6 confirmations/);

  chain.tip += 3;
  chain.utxos[0].value = amount + 4321; // overfunded: the extra must reach the destination, not the miner
  const out = await cli('reveal', '--rune', 'BLOCK•HARVEST', '--broadcast', '--altar', `http://127.0.0.1:${altarHttp.address().port}`, '--admin-token', 'tok');
  assert.match(out.stdout, /Self-check passed/);
  assert.match(out.stdout, /Bound on .*\/s\/BLOCKHARVEST/);
  assert.equal(chain.broadcasts.length, 1);

  const saved = JSON.parse(await readFile(file, 'utf8'));
  const check = checkReveal(chain.broadcasts[0], { commitment: saved.commitment, name: 'BLOCKHARVEST' });
  const sent = bitcoin.Transaction.fromHex(chain.broadcasts[0]);
  assert.equal(Number(sent.outs[0].value), saved.postage + 4321);
  assert.equal(amount + 4321 - Number(sent.outs[0].value), saved.revealFee, 'fee stays at the planned amount');
  assert.deepEqual(check.problems, []);
  assert.equal(altar.spells.get('BLOCKHARVEST').etcher, DEST);
  assert.equal(altar.spells.get('BLOCKHARVEST').price, 5);
});
