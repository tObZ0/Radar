// Real Lightning backends for the altar. Each returns BOLT11 invoices from a node
// or wallet you control and reports settlement (with the preimage when the
// backend exposes it). Selected with SIGIL_LIGHTNING=lnd|cln|lnbits|blink|none|sim.
import http from 'node:http';
import https from 'node:https';
import { readFileSync } from 'node:fs';
import { SimLightning } from './public/lib/l402.js';

const b64ToHex = (s) => Buffer.from(s, 'base64').toString('hex');
const HASH = /^[0-9a-f]{64}$/;

// Small JSON client on node:https so a node's self-signed TLS cert can be pinned.
export function request(base, path, { method = 'GET', headers = {}, body, ca, timeout = 15000 } = {}) {
  const url = new URL(String(base).replace(/\/+$/, '') + path);
  const lib = url.protocol === 'https:' ? https : http;
  const data = body === undefined ? undefined : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = lib.request(url, {
      method, ca, timeout,
      headers: { accept: 'application/json', ...(data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {}), ...headers },
    }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (text += c));
      res.on('end', () => {
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON error page */ }
        if (res.statusCode >= 400) {
          const msg = json?.message ?? json?.error?.message ?? json?.error ?? json?.detail ?? text.slice(0, 200);
          return reject(Object.assign(new Error(`${url.host} ${res.statusCode}: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`), { status: res.statusCode }));
        }
        resolve(json);
      });
    });
    req.on('timeout', () => req.destroy(new Error(`${url.host} timed out`)));
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

const readMaybe = (path) => (path ? readFileSync(path) : undefined);
function need(env, ...keys) {
  for (const k of keys) if (!env[k]) throw new Error(`${k} is required for this Lightning backend`);
}

/** LND REST (lnd.conf: restlisten). Use an invoice macaroon: it can create and read invoices, nothing else. */
export class LndLightning {
  constructor({ url, macaroonHex, cert }) {
    Object.assign(this, { url, cert, name: 'lnd', simulated: false });
    this.headers = { 'Grpc-Metadata-macaroon': macaroonHex };
  }
  static fromEnv(env) {
    need(env, 'LND_REST_URL');
    const macaroonHex = env.LND_MACAROON_HEX ?? (env.LND_MACAROON_PATH && readFileSync(env.LND_MACAROON_PATH).toString('hex'));
    if (!macaroonHex) throw new Error('LND_MACAROON_PATH or LND_MACAROON_HEX is required (use invoice.macaroon)');
    return new LndLightning({ url: env.LND_REST_URL, macaroonHex, cert: readMaybe(env.LND_TLS_CERT_PATH) });
  }
  async createInvoice(sats, memo, expiry = 3600) {
    const r = await request(this.url, '/v1/invoices', { method: 'POST', headers: this.headers, ca: this.cert, body: { value: String(sats), memo, expiry: String(expiry) } });
    return { invoice: r.payment_request, paymentHash: b64ToHex(r.r_hash) };
  }
  async lookup(paymentHash) {
    if (!HASH.test(paymentHash)) throw new Error('bad payment hash');
    const r = await request(this.url, `/v1/invoice/${paymentHash}`, { headers: this.headers, ca: this.cert });
    const settled = r.state === 'SETTLED' || r.settled === true;
    return { settled, preimage: settled && r.r_preimage ? b64ToHex(r.r_preimage) : undefined };
  }
}

/** Core Lightning via the clnrest plugin. Create a restricted rune:
 *  lightning-cli createrune restrictions='[["method=invoice","method=listinvoices"]]' */
export class ClnLightning {
  constructor({ url, rune, cert }) {
    Object.assign(this, { url, cert, name: 'cln', simulated: false });
    this.headers = { Rune: rune };
  }
  static fromEnv(env) {
    need(env, 'CLN_REST_URL', 'CLN_RUNE');
    return new ClnLightning({ url: env.CLN_REST_URL, rune: env.CLN_RUNE, cert: readMaybe(env.CLN_TLS_CERT_PATH) });
  }
  async createInvoice(sats, memo, expiry = 3600) {
    const label = `sigil-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const r = await request(this.url, '/v1/invoice', { method: 'POST', headers: this.headers, ca: this.cert, body: { amount_msat: sats * 1000, label, description: memo, expiry } });
    return { invoice: r.bolt11, paymentHash: r.payment_hash };
  }
  async lookup(paymentHash) {
    if (!HASH.test(paymentHash)) throw new Error('bad payment hash');
    const r = await request(this.url, '/v1/listinvoices', { method: 'POST', headers: this.headers, ca: this.cert, body: { payment_hash: paymentHash } });
    const inv = r.invoices?.[0];
    const settled = inv?.status === 'paid';
    return { settled, preimage: settled ? inv.payment_preimage : undefined };
  }
}

/** LNbits wallet (self-hosted or hosted). Use the wallet's invoice/read key, never the admin key. */
export class LnbitsLightning {
  constructor({ url, key }) {
    Object.assign(this, { url, name: 'lnbits', simulated: false });
    this.headers = { 'X-Api-Key': key };
  }
  static fromEnv(env) {
    need(env, 'LNBITS_URL', 'LNBITS_INVOICE_KEY');
    return new LnbitsLightning({ url: env.LNBITS_URL, key: env.LNBITS_INVOICE_KEY });
  }
  async createInvoice(sats, memo, expiry = 3600) {
    const r = await request(this.url, '/api/v1/payments', { method: 'POST', headers: this.headers, body: { out: false, amount: sats, memo, expiry } });
    return { invoice: r.bolt11 ?? r.payment_request, paymentHash: r.payment_hash };
  }
  async lookup(paymentHash) {
    if (!HASH.test(paymentHash)) throw new Error('bad payment hash');
    const r = await request(this.url, `/api/v1/payments/${paymentHash}`, { headers: this.headers });
    const settled = r.paid === true;
    const preimage = r.preimage ?? r.details?.preimage;
    // LNbits reports an all-zero preimage for unsettled or internal payments.
    return { settled, preimage: settled && preimage && !/^0+$/.test(preimage) ? preimage : undefined };
  }
}

/**
 * Blink (blink.sv) GraphQL API: a free hosted wallet, so an altar can bill
 * real sats without running a node. Custodial: Blink holds the sats until you
 * withdraw them. Create a key in the Blink dashboard with the Read and Receive
 * scopes only; this backend never sends.
 */
export class BlinkLightning {
  constructor({ url = 'https://api.blink.sv/graphql', key, walletId = null }) {
    Object.assign(this, { url, name: 'blink', simulated: false, wallet: walletId });
    this.headers = { 'X-API-KEY': key };
  }
  static fromEnv(env) {
    need(env, 'BLINK_API_KEY');
    return new BlinkLightning({ url: env.BLINK_API_URL || undefined, key: env.BLINK_API_KEY, walletId: env.BLINK_WALLET_ID || null });
  }
  async gql(query, variables, pick) {
    const u = new URL(this.url);
    const r = await request(u.origin, u.pathname, { method: 'POST', headers: this.headers, body: { query, variables } });
    if (r?.errors?.length) throw new Error(`blink: ${r.errors.map((e) => e.message).join('; ')}`);
    const out = pick(r?.data);
    if (out?.errors?.length) throw new Error(`blink: ${out.errors.map((e) => e.message).join('; ')}`);
    return out;
  }
  async walletId() {
    if (this.wallet) return this.wallet;
    const wallets = await this.gql('query { me { defaultAccount { wallets { id walletCurrency } } } }', {}, (d) => d?.me?.defaultAccount?.wallets);
    const btc = wallets?.find((w) => w.walletCurrency === 'BTC');
    if (!btc) throw new Error('blink: this account has no BTC wallet (or the key lacks the Read scope)');
    return (this.wallet = btc.id);
  }
  async createInvoice(sats, memo, expiry = 3600) {
    const walletId = await this.walletId();
    const p = await this.gql(
      'mutation ($input: LnInvoiceCreateInput!) { lnInvoiceCreate(input: $input) { invoice { paymentRequest paymentHash } errors { message } } }',
      { input: { walletId, amount: sats, memo: String(memo).slice(0, 600), expiresIn: Math.max(1, Math.ceil(expiry / 60)) } },
      (d) => d?.lnInvoiceCreate,
    );
    if (!p?.invoice) throw new Error('blink: no invoice returned');
    return { invoice: p.invoice.paymentRequest, paymentHash: p.invoice.paymentHash };
  }
  async lookup(paymentHash) {
    if (!HASH.test(paymentHash)) throw new Error('bad payment hash');
    const walletId = await this.walletId();
    const txs = await this.gql(
      `query ($w: WalletId!, $h: PaymentHash!) { me { defaultAccount { walletById(walletId: $w) {
        transactionsByPaymentHash(paymentHash: $h) { direction status settlementVia {
          ... on SettlementViaLn { preImage } ... on SettlementViaIntraLedger { preImage } } } } } } }`,
      { w: walletId, h: paymentHash },
      (d) => d?.me?.defaultAccount?.walletById?.transactionsByPaymentHash,
    );
    const got = (txs ?? []).find((t) => t.direction === 'RECEIVE' && t.status === 'SUCCESS');
    const preimage = got?.settlementVia?.preImage;
    return { settled: Boolean(got), preimage: got && preimage && HASH.test(preimage) ? preimage : undefined };
  }
}

/** No node configured: the altar refuses paid calls instead of handing out fake invoices. */
export class NoLightning {
  constructor() { Object.assign(this, { name: 'none', simulated: false }); }
  async createInvoice() {
    throw Object.assign(new Error('this altar has no Lightning node yet, so paid calls are switched off (set SIGIL_LIGHTNING with LNbits, LND or CLN)'), { status: 503, code: 'billing_offline' });
  }
  async lookup() { return { settled: false }; }
}

export function lightningFromEnv(env = process.env, fallback = 'sim') {
  const kind = (env.SIGIL_LIGHTNING || fallback).toLowerCase();
  if (kind === 'none') return new NoLightning();
  if (kind === 'lnd') return LndLightning.fromEnv(env);
  if (kind === 'cln') return ClnLightning.fromEnv(env);
  if (kind === 'lnbits') return LnbitsLightning.fromEnv(env);
  if (kind === 'blink') return BlinkLightning.fromEnv(env);
  if (kind === 'sim') return new SimLightning();
  throw new Error(`SIGIL_LIGHTNING must be lnd, cln, lnbits, blink, none or sim (got "${kind}")`);
}
