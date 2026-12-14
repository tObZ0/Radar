// L402: HTTP 402 + Lightning. A challenge carries a macaroon (bearer token bound
// to a payment hash) and an invoice. Paying the invoice reveals the preimage;
// `Authorization: L402 <macaroon>:<preimage>` then unlocks the call.
// The macaroon here is a compact HMAC-chained token with first-party caveats.

const enc = new TextEncoder();
const subtle = globalThis.crypto.subtle;

export const b64u = {
  enc: (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0)),
};
export const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const unhex = (h) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));

export async function sha256(bytes) {
  return new Uint8Array(await subtle.digest('SHA-256', typeof bytes === 'string' ? enc.encode(bytes) : bytes));
}

async function hmac(key, msg) {
  const k = await subtle.importKey('raw', typeof key === 'string' ? enc.encode(key) : key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await subtle.sign('HMAC', k, enc.encode(msg)));
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

export function randomBytes(n) {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

// Macaroon signature = HMAC chain: sig0 = HMAC(root, id); sigN = HMAC(sigN-1, caveatN)
async function chain(rootKey, id, caveats) {
  let sig = await hmac(rootKey, id);
  for (const c of caveats) sig = await hmac(sig, c);
  return sig;
}

export async function mintMacaroon(rootKey, { paymentHash, caveats }) {
  const id = `v0:${paymentHash}`;
  const sig = await chain(rootKey, id, caveats);
  return b64u.enc(enc.encode(JSON.stringify({ id, c: caveats, s: hex(sig) })));
}

export function readMacaroon(token) {
  const m = JSON.parse(new TextDecoder().decode(b64u.dec(token)));
  if (typeof m.id !== 'string' || !Array.isArray(m.c) || typeof m.s !== 'string') throw new Error('malformed macaroon');
  return m;
}

/** Check a macaroon's signature and expiry only (no preimage). Returns its payment hash and caveats. */
export async function verifyMacaroon(rootKey, token, { now = Date.now() } = {}) {
  const mac = readMacaroon(token);
  const expect = await chain(rootKey, mac.id, mac.c);
  if (!timingSafeEqual(expect, unhex(mac.s))) throw new Error('macaroon signature invalid');
  const caveats = Object.fromEntries(mac.c.map((c) => c.split('=', 2)));
  if (caveats.expires && now > Number(caveats.expires)) throw new Error('macaroon expired');
  return { paymentHash: mac.id.slice(3), caveats };
}

/** Verify macaroon + preimage. Returns the caveat map on success, throws on failure. */
export async function verifyL402(rootKey, header, { now = Date.now() } = {}) {
  const m = /^L402\s+([A-Za-z0-9_-]+):([0-9a-f]{64})$/i.exec(header ?? '');
  if (!m) throw new Error('expected "L402 <macaroon>:<preimage>"');
  const mac = readMacaroon(m[1]);
  const expect = await chain(rootKey, mac.id, mac.c);
  if (!timingSafeEqual(expect, unhex(mac.s))) throw new Error('macaroon signature invalid');
  const paymentHash = mac.id.slice(3);
  if (hex(await sha256(unhex(m[2]))) !== paymentHash) throw new Error('preimage does not match payment hash');
  const caveats = Object.fromEntries(mac.c.map((c) => c.split('=', 2)));
  if (caveats.expires && now > Number(caveats.expires)) throw new Error('macaroon expired');
  return { paymentHash, caveats, macaroon: m[1] };
}

/**
 * Lightning backend interface (see ../../lightning.js for LND, CLN and LNbits):
 *   name, simulated
 *   createInvoice(sats, memo) -> { invoice, paymentHash }      paymentHash: hex
 *   lookup(paymentHash)       -> { settled, preimage? }         preimage: hex, once settled
 * `SimLightning` is a self-contained wallet so the 402 dance runs with no node;
 * it alone also has pay(invoice).
 */
export class SimLightning {
  constructor() { this.invoices = new Map(); this.byHash = new Map(); this.name = 'sim'; this.simulated = true; }
  async lookup(paymentHash) {
    const inv = this.byHash.get(paymentHash);
    return inv?.paid ? { settled: true, preimage: inv.preimage } : { settled: false };
  }
  async createInvoice(sats, memo) {
    const preimage = randomBytes(32);
    const paymentHash = hex(await sha256(preimage));
    // "lnsim" prefix: deliberately not a payable BOLT11 string.
    const invoice = `lnsim${sats}n1${paymentHash.slice(0, 40)}`;
    const rec = { sats, memo, paymentHash, preimage: hex(preimage), paid: false };
    this.invoices.set(invoice, rec);
    this.byHash.set(paymentHash, rec);
    return { invoice, paymentHash };
  }
  // Simulated "pay": returns the preimage, as a real wallet would on settlement.
  async pay(invoice) {
    const inv = this.invoices.get(invoice);
    if (!inv) throw new Error('unknown invoice');
    inv.paid = true;
    return { preimage: inv.preimage, sats: inv.sats };
  }
}
