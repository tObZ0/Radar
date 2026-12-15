// Bind a spell from a confirmed reveal transaction on Bitcoin, reading nothing
// but the chain (through a mempool.space-compatible API). The spell's whole
// configuration lives in the transaction itself: the runestone in the
// OP_RETURN, and the `sigil` manifest inscribed in the reveal's witness. So
// binding needs no admin and no trust: anyone may submit a txid, and the
// result is the same.
//
// Checks, in ord's terms:
//   - the reveal is confirmed; its runestone etches a named rune;
//   - the runestone bytes are exactly what Sigil's blueprint makes from the
//     inscribed manifest (so no cenotaph, no extra fields, no tampering);
//   - input 0 spends a taproot output by script path, its tapscript is
//     `<key> OP_CHECKSIG <envelope>` with that manifest and the name commitment;
//   - the commit output had 6+ confirmations when the reveal was mined;
//   - the name is long enough for the reveal's block height.
// What a transaction alone cannot show is that nobody etched the same name
// earlier (ord would then treat this one as no etching). An altar with an
// ord indexer (ORD_URL) checks that too.
import * as bitcoin from 'bitcoinjs-lib';
import { rawPushes, NETWORKS, COMMIT_CONFIRMATIONS } from './reveal.js';
import { decipher, toHex, spaced } from './public/lib/runes.js';
import { blueprint } from './public/lib/altar.js';

const dec = new TextDecoder();
const TXID = /^[0-9a-f]{64}$/;
const bad = (msg, status = 422) => Object.assign(new Error(msg), { status, code: 'not_a_sigil_etching' });

/** Parse an ord envelope out of a tapscript: { tags: Map<number, bytes[]>, body: bytes } or null. */
export function readEnvelope(tapscript) {
  const p = rawPushes(tapscript);
  const start = p.findIndex((d, i) => i > 0 && d.length === 3 && dec.decode(d) === 'ord' && p[i - 1].length === 0);
  if (start < 0) return null;
  const tags = new Map();
  let i = start + 1;
  while (i < p.length && p[i].length > 0) {
    const tag = p[i].length === 1 ? p[i][0] : -1;
    const val = p[i + 1] ?? new Uint8Array();
    if (!tags.has(tag)) tags.set(tag, []);
    tags.get(tag).push(val);
    i += 2;
  }
  const body = p.slice(i + 1).reduce((acc, d) => Uint8Array.from([...acc, ...d]), new Uint8Array());
  return { tags, body };
}

export class ChainBinder {
  constructor({ network = 'mainnet', api, ord = null, fetchImpl = globalThis.fetch } = {}) {
    const n = NETWORKS[network];
    if (!n) throw new Error(`unknown network ${network}`);
    Object.assign(this, { network, net: n.net, api: (api ?? n.api).replace(/\/+$/, ''), ord, fetch: fetchImpl });
  }

  async get(path, as = 'text') {
    const r = await this.fetch(`${this.api}${path}`);
    if (r.status === 404 || r.status === 400) throw bad(`${path.startsWith('/block/') ? 'block' : 'transaction'} ${(path.split('/')[2] ?? '').slice(0, 12)}… not found on ${this.network}`, 404);
    if (!r.ok) throw Object.assign(new Error(`chain API answered ${r.status}`), { status: 502, code: 'chain_unavailable' });
    return as === 'json' ? r.json() : r.text();
  }

  async inspect(txid) {
    txid = String(txid ?? '').trim().toLowerCase();
    if (!TXID.test(txid)) throw bad('txid must be 64 hex characters', 400);
    const [hex, status] = await Promise.all([this.get(`/tx/${txid}/hex`), this.get(`/tx/${txid}/status`, 'json')]);
    if (!status.confirmed) throw bad('the reveal is not confirmed yet; bind it once it is in a block', 409);
    const height = status.block_height;
    const tx = bitcoin.Transaction.fromHex(hex.trim());
    if (tx.getId() !== txid) throw bad('chain API returned a different transaction', 502);

    // The runestone: ord reads the first output that starts OP_RETURN OP_13.
    const ret = tx.outs.find((o) => o.script[0] === 0x6a && o.script[1] === 0x5d);
    if (!ret) throw bad('this transaction has no runestone');
    let rs;
    try { rs = decipher(ret.script); } catch (e) { throw bad(`runestone does not decode: ${e.message}`); }
    if (!rs.etching?.name) throw bad('this runestone does not etch a named rune');
    const { name } = rs.etching;

    // The manifest, inscribed in input 0's tapscript (witness: sig, tapscript, control block).
    const w = tx.ins[0]?.witness ?? [];
    if (w.length !== 3) throw bad('input 0 is not a script-path spend with a Sigil tapscript');
    const env = readEnvelope(w[1]);
    if (!env) throw bad('no inscription envelope in the reveal');
    if (dec.decode(env.tags.get(7)?.[0] ?? new Uint8Array()) !== 'sigil') throw bad('the inscription is not a sigil manifest');
    let m;
    try { m = JSON.parse(dec.decode(env.body)); } catch { throw bad('the sigil manifest is not JSON'); }
    if (m?.p !== 'sigil' || m.op !== 'bind') throw bad('the manifest is not a sigil bind');

    // Rebuild everything from the manifest + runestone and demand byte equality.
    const t = rs.etching.terms ?? {};
    let b;
    try {
      b = blueprint({
        rune: m.rune, symbol: rs.etching.symbol ?? '¤', school: m.school, prompt: m.prompt, feed: m.feed,
        price: m.price, tide: m.tide, manaPer: m.mana?.per, divisibility: rs.etching.divisibility,
        premine: String(rs.etching.premine ?? 0n), amount: String(t.amount ?? 0n), cap: String(t.cap ?? 0n),
      }, height);
    } catch (e) { throw bad(`the etching breaks a rule at block ${height}: ${e.message}`); }
    if (b.fields.name !== name) throw bad(`the manifest names ${m.rune} but the runestone etches ${name}`);
    if (toHex(b.script) !== toHex(ret.script)) throw bad('the runestone is not the one Sigil builds for this manifest');
    if (!toHex(w[1]).endsWith(toHex(b.envelope)) || w[1][0] !== 0x20 || w[1][33] !== 0xac) throw bad('the tapscript is not <key> OP_CHECKSIG <sigil envelope>');
    if (tx.outs.filter((o) => o.script[0] === 0x6a).length > 1) throw bad('more than one OP_RETURN output');

    // The commit: a taproot output with 6+ confirmations when the reveal was mined.
    const prev = toHex(Uint8Array.from(tx.ins[0].hash).reverse());
    const [prevHex, prevStatus] = await Promise.all([this.get(`/tx/${prev}/hex`), this.get(`/tx/${prev}/status`, 'json')]);
    const out = bitcoin.Transaction.fromHex(prevHex.trim()).outs[tx.ins[0].index];
    if (!out || !(out.script.length === 34 && out.script[0] === 0x51 && out.script[1] === 0x20)) throw bad('the reveal does not spend a taproot output');
    const confs = prevStatus.confirmed ? height - prevStatus.block_height + 1 : 0;
    if (confs < COMMIT_CONFIRMATIONS) throw bad(`the commit had ${confs} confirmations at the reveal; ord needs ${COMMIT_CONFIRMATIONS}`);

    // Rune id is block:tx-index.
    const txids = await this.get(`/block/${status.block_hash}/txids`, 'json');
    const index = txids.indexOf(txid);
    if (index < 0) throw bad('reveal not found in its block', 502);
    const id = `${height}:${index}`;

    if (this.ord) {
      const r = await this.ord.rune(name);
      if (!r) throw bad(`ord does not know ${spaced(name)} yet; try again in a few blocks`, 409);
      if (r.id !== id) throw bad(`${spaced(name)} was etched earlier as ${r.id}; this reveal is not the etching`, 409);
    }

    const out0 = tx.outs[0];
    let etcher;
    try { etcher = bitcoin.address.fromOutputScript(out0.script, this.net); } catch { etcher = null; }
    return { txid, id, height, etcher, fields: b.fields, manifest: m, ordChecked: Boolean(this.ord) };
  }
}
