import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { LndLightning, ClnLightning, LnbitsLightning, BlinkLightning, lightningFromEnv } from '../lightning.js';
import { Altar, SimChain } from '../public/lib/altar.js';

// One fake node that speaks all three wire formats.
const invoices = new Map(); // hash hex -> { preimage hex, sats, paid }
const seen = [];
function newInvoice(sats) {
  const pre = randomBytes(32);
  const hash = createHash('sha256').update(pre).digest('hex');
  invoices.set(hash, { preimage: pre.toString('hex'), sats, paid: false });
  return hash;
}
const server = http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  const b = body ? JSON.parse(body) : {};
  seen.push({ path: req.url, headers: req.headers, body: b });
  const send = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  const u = new URL(req.url, 'http://x');
  // LND
  if (u.pathname === '/lnd/v1/invoices') {
    if (req.headers['grpc-metadata-macaroon'] !== 'abcd') return send({ message: 'verification failed' }, 401);
    const h = newInvoice(Number(b.value));
    return send({ r_hash: Buffer.from(h, 'hex').toString('base64'), payment_request: `lnbc${b.value}n1lnd${h.slice(0, 8)}`, add_index: '1' });
  }
  if (u.pathname.startsWith('/lnd/v1/invoice/')) {
    const inv = invoices.get(u.pathname.split('/').pop());
    if (!inv) return send({ message: 'unable to locate invoice' }, 404);
    return send({ state: inv.paid ? 'SETTLED' : 'OPEN', settled: inv.paid, r_preimage: Buffer.from(inv.preimage, 'hex').toString('base64') });
  }
  // CLN clnrest
  if (u.pathname === '/cln/v1/invoice') {
    if (req.headers.rune !== 'r1') return send({ code: 1501, message: 'Not authorized' }, 401);
    const h = newInvoice(b.amount_msat / 1000);
    return send({ payment_hash: h, bolt11: `lnbc1cln${h.slice(0, 8)}`, expires_at: 0 }, 201);
  }
  if (u.pathname === '/cln/v1/listinvoices') {
    const inv = invoices.get(b.payment_hash);
    return send({ invoices: inv ? [{ status: inv.paid ? 'paid' : 'unpaid', ...(inv.paid ? { payment_preimage: inv.preimage } : {}) }] : [] });
  }
  // LNbits
  if (u.pathname === '/lnbits/api/v1/payments' && req.method === 'POST') {
    if (req.headers['x-api-key'] !== 'k1') return send({ detail: 'Invalid key' }, 401);
    const h = newInvoice(b.amount);
    return send({ payment_hash: h, payment_request: `lnbc1lnbits${h.slice(0, 8)}` }, 201);
  }
  if (u.pathname.startsWith('/lnbits/api/v1/payments/')) {
    const inv = invoices.get(u.pathname.split('/').pop());
    return send({ paid: Boolean(inv?.paid), preimage: inv?.paid ? inv.preimage : '0'.repeat(64) });
  }
  // Blink GraphQL (shapes from Blink's public schema.graphql)
  if (u.pathname === '/blink/graphql' && req.method === 'POST') {
    if (req.headers['x-api-key'] !== 'bk') return send({ errors: [{ message: 'Not authorized' }] }, 401);
    const q = b.query;
    if (q.includes('wallets {')) return send({ data: { me: { defaultAccount: { wallets: [{ id: 'usd-w', walletCurrency: 'USD' }, { id: 'btc-w', walletCurrency: 'BTC' }] } } } });
    if (q.includes('lnInvoiceCreate')) {
      const { walletId, amount, expiresIn } = b.variables.input;
      if (walletId !== 'btc-w' || !Number.isInteger(expiresIn)) return send({ data: { lnInvoiceCreate: { invoice: null, errors: [{ message: 'bad input' }] } } });
      const h = newInvoice(amount);
      return send({ data: { lnInvoiceCreate: { invoice: { paymentRequest: `lnbc1blink${h.slice(0, 8)}`, paymentHash: h }, errors: [] } } });
    }
    if (q.includes('transactionsByPaymentHash')) {
      const inv = invoices.get(b.variables.h);
      const txs = inv?.paid ? [{ direction: 'RECEIVE', status: 'SUCCESS', settlementVia: { preImage: inv.preimage } }] : [];
      return send({ data: { me: { defaultAccount: { walletById: { transactionsByPaymentHash: txs } } } } });
    }
  }
  send({ message: 'nope' }, 404);
});
await new Promise((r) => server.listen(0, r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => server.close());

const backends = {
  lnd: new LndLightning({ url: `${base}/lnd/`, macaroonHex: 'abcd' }),
  cln: new ClnLightning({ url: `${base}/cln/`, rune: 'r1' }),
  lnbits: new LnbitsLightning({ url: `${base}/lnbits/`, key: 'k1' }),
  blink: new BlinkLightning({ url: `${base}/blink/graphql`, key: 'bk' }),
};
const ask = (altar, path, init = {}) => altar.handle(new Request(`http://altar${path}`, init));
const post = (b, headers = {}) => ({ method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(b) });

for (const [name, ln] of Object.entries(backends)) {
  test(`${name}: real invoice -> unpaid -> paid -> settle -> L402 call`, async () => {
    const altar = new Altar({ rootKey: 'k', lightning: ln, chain: new SimChain(980000), sim: false });
    await altar.etch({ rune: 'PAID•OMENS', school: 'omen', price: 21 });

    const wall = await ask(altar, '/s/PAIDOMENS?calls=2');
    assert.equal(wall.status, 402);
    const { pay, price } = await wall.json();
    assert.equal(price.sats, 42);
    assert.match(pay.invoice, /^lnbc/);
    assert.equal(invoices.get([...invoices.keys()].pop()).sats, 42);

    assert.equal((await ask(altar, '/api/pay', post({ invoice: pay.invoice }))).status, 404); // no fake wallet
    assert.equal((await (await ask(altar, '/api/settle', post({ macaroon: pay.macaroon }))).json()).settled, false);

    [...invoices.values()].pop().paid = true; // the payer's wallet settles it
    const st = await (await ask(altar, '/api/settle', post({ macaroon: pay.macaroon }))).json();
    assert.equal(st.settled, true);
    assert.match(st.preimage, /^[0-9a-f]{64}$/);

    const ok = await ask(altar, '/s/PAIDOMENS', { headers: { authorization: st.authorization } });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).callsLeft, 1);
  });
}

test('backends surface auth errors from the node', async () => {
  const bad = new LndLightning({ url: `${base}/lnd/`, macaroonHex: 'ffff' });
  await assert.rejects(bad.createInvoice(1, 'x'), /401: verification failed/);
});

test('settle refuses forged macaroons', async () => {
  const altar = new Altar({ rootKey: 'k', lightning: backends.lnd, chain: new SimChain(980000), sim: false });
  const forged = Buffer.from(JSON.stringify({ id: `v0:${'a'.repeat(64)}`, c: [], s: '00' })).toString('base64url');
  assert.equal((await ask(altar, '/api/settle', post({ macaroon: forged }))).status, 401);
});

test('real-money altar: no sim mint, no free holder casts, etch needs admin token', async () => {
  const altar = new Altar({ rootKey: 'k', lightning: backends.lnbits, chain: new SimChain(980000), sim: false, adminToken: 's3cret' });
  assert.equal((await ask(altar, '/api/etch', post({ rune: 'ANY•OMENS', school: 'omen' }))).status, 401);
  assert.equal((await ask(altar, '/api/etch', post({ rune: 'ANY•OMENS', school: 'omen' }, { authorization: 'Bearer s3cret' }))).status, 201);
  assert.equal((await ask(altar, '/api/mint', post({ rune: 'ANYOMENS', address: 'bc1q' }))).status, 404);
  assert.equal((await ask(altar, '/api/mine', { method: 'POST' })).status, 404);
  assert.equal((await ask(altar, '/s/ANYOMENS', { headers: { authorization: 'Rune bc1qholderaddress22', 'x-rune-signature': 'x' } })).status, 501);
});

test('env selects a backend and reports missing settings', () => {
  assert.equal(lightningFromEnv({}).name, 'sim');
  assert.equal(lightningFromEnv({ SIGIL_LIGHTNING: 'lnbits', LNBITS_URL: base, LNBITS_INVOICE_KEY: 'k' }).name, 'lnbits');
  assert.throws(() => lightningFromEnv({ SIGIL_LIGHTNING: 'cln', CLN_REST_URL: base }), /CLN_RUNE/);
  assert.throws(() => lightningFromEnv({ SIGIL_LIGHTNING: 'bolt12' }), /must be/);
  assert.equal(lightningFromEnv({ SIGIL_LIGHTNING: 'blink', BLINK_API_KEY: 'x' }).name, 'blink');
  assert.throws(() => lightningFromEnv({ SIGIL_LIGHTNING: 'blink' }), /BLINK_API_KEY/);
  assert.equal(lightningFromEnv({}, 'none').name, 'none');
});
