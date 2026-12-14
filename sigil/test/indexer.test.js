import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Signer } from 'bip322-js';
import { OrdIndexer, OrdHolders, decimalToUnits, bip322Verify } from '../indexer.js';
import { Altar, SimChain, holderMessage } from '../public/lib/altar.js';

// Key and address from the BIP-322 test vectors.
const WIF = 'L3VFeEujGtevx9w18HD1fhRbCH67Az2dpCymeRE1SoPK6XQtaN2k';
const ADDR = 'bc1q9vza2e8x573nczrlzms0wvx3gsqjx7vavgkx0l';

let hits = 0;
let runesIndexed = true;
const ord = http.createServer((req, res) => {
  hits++;
  const send = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(o === null ? '' : JSON.stringify(o)); };
  if (req.headers.accept !== 'application/json') return send({ error: 'html only' }, 406);
  if (req.url === '/rune/HELDOMENS') return send({ entry: { divisibility: 1, spaced_rune: 'HELD•OMENS', symbol: 'ᚱ' }, id: '900000:1', mintable: true, parent: null });
  if (req.url.startsWith('/rune/')) return send(null, 404);
  if (req.url === `/address/${ADDR}`) {
    return send({ outputs: [], inscriptions: [], sat_balance: 546, runes_balances: runesIndexed ? [['OTHER•RUNE', '9', null], ['HELD•OMENS', '2500.5', 'ᚱ']] : null });
  }
  if (req.url.startsWith('/address/')) return send({ outputs: [], inscriptions: [], sat_balance: 0, runes_balances: [] });
  send(null, 404);
});
await new Promise((r) => ord.listen(0, r));
after(() => ord.close());
const ORD = `http://127.0.0.1:${ord.address().port}`;

const ask = (altar, path, init = {}) => altar.handle(new Request(`http://altar${path}`, init));

test('decimal strings convert to base units exactly', () => {
  assert.equal(decimalToUnits('2500.5', 1), 25005n);
  assert.equal(decimalToUnits('7', 3), 7000n);
  assert.equal(decimalToUnits('0.001', 3), 1n);
  assert.throws(() => decimalToUnits('1.25', 1));
  assert.throws(() => decimalToUnits('-1', 0));
});

test('BIP-322 verification accepts the spec vector and rejects tampering', async () => {
  const sig = 'AkcwRAIgZRfIY3p7/DoVTty6YZbWS71bc5Vct9p9Fia83eRmw2QCICK/ENGfwLtptFluMGs2KsqoNSk89pO7F29zJLUx9a/sASECx/EgAxlkQpQ9hYjgGu6EBCPMVPwVIVJqO4XCsMvViHI=';
  assert.equal(await bip322Verify(ADDR, 'Hello World', sig), true);
  assert.equal(await bip322Verify(ADDR, 'Hello World!', sig), false);
  assert.equal(await bip322Verify(ADDR, 'Hello World', 'not base64 at all'), false);
});

test('ord balances + BIP-322: holder casts free, mana per block, wrong key refused', async () => {
  const chain = new SimChain(980000);
  const altar = new Altar({ rootKey: 'k', chain, sim: false, holders: new OrdHolders({ indexer: new OrdIndexer({ url: ORD }) }) });
  await altar.etch({ rune: 'HELD•OMENS', school: 'omen', manaPer: '10000' }); // 25005 units -> 2 casts per block
  const spell = altar.spells.get('HELDOMENS');
  const cast = (sig, address = ADDR) => ask(altar, '/s/HELDOMENS', { headers: { authorization: `Rune ${address}`, 'x-rune-signature': sig } });

  const bal = await (await ask(altar, `/api/balance?rune=HELDOMENS&address=${ADDR}`)).json();
  assert.equal(bal.balance, '25005');
  assert.equal(bal.mana.perBlock, 2);
  assert.equal(bal.sign, holderMessage(spell, 980000));

  const sig = Signer.sign(WIF, ADDR, holderMessage(spell, 980000));
  assert.equal((await cast(sig)).status, 200);
  const second = await (await cast(sig)).json();
  assert.equal(second.manaLeft, 0);
  assert.equal((await cast(sig)).status, 402, 'third cast in one block must pay');

  chain.mine();
  assert.equal((await cast(sig)).status, 200, 'signature from 1 block ago still valid, mana refilled');
  chain.mine(2);
  assert.equal((await cast(sig)).status, 401, 'signature 3 blocks old is stale');

  const other = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';
  assert.equal((await cast(Signer.sign(WIF, ADDR, holderMessage(spell, chain.tip())), other)).status, 401, 'sig for another address');
});

test('a rune not on chain gives no mana; ord without rune index is reported', async () => {
  const altar = new Altar({ rootKey: 'k', chain: new SimChain(980000), sim: false, holders: new OrdHolders({ indexer: new OrdIndexer({ url: ORD }), verify: async () => true }) });
  await altar.etch({ rune: 'GHOST•OMENS', school: 'omen' });
  const r = await ask(altar, '/s/GHOSTOMENS', { headers: { authorization: `Rune ${ADDR}`, 'x-rune-signature': 'x' } });
  assert.equal(r.status, 402);

  runesIndexed = false;
  await altar.etch({ rune: 'HELD•OMENS', school: 'omen' });
  const fresh = new Altar({ rootKey: 'k', chain: new SimChain(980000), sim: false, holders: new OrdHolders({ indexer: new OrdIndexer({ url: ORD }), verify: async () => true }) });
  await fresh.etch({ rune: 'HELD•OMENS', school: 'omen' });
  const e = await (await ask(fresh, '/s/HELDOMENS', { headers: { authorization: `Rune ${ADDR}`, 'x-rune-signature': 'x' } })).json();
  assert.equal(e.error, 'indexer_unavailable');
  assert.match(e.detail, /--index-runes/);
  runesIndexed = true;
});

test('address lookups are cached briefly', async () => {
  const idx = new OrdIndexer({ url: ORD });
  const before = hits;
  for (let i = 0; i < 5; i++) await idx.balance('HELD•OMENS', ADDR);
  assert.equal(hits - before, 2); // one /rune, one /address
});
