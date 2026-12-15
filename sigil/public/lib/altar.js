// The Altar: spell registry, mana, pricing, revenue split, and the HTTP surface.
// `altar.handle(Request) -> Response` uses only Web-standard APIs, so the same
// code serves real HTTP in Node and runs fully inside the browser demo.

import {
  parseSpaced, spaced, runeToBigInt, encipher, runestoneScript, decipher,
  commitment, minimumLength, estimateHeight, toHex,
} from './runes.js';
import { mintMacaroon, verifyL402, verifyMacaroon, SimLightning, sha256, hex } from './l402.js';

export const SCHOOLS = {
  oracle: 'Answers with a model, steered by the etcher\'s incantation',
  scry: 'Reads live chain state: fees, tip, the leyline of busiest spells',
  omen: 'Block-seeded randomness: every block casts new lots',
};
export const SPLIT = { etcher: 80, hoard: 15, altar: 5 }; // percent of each paid call
const FEEDS = ['fees', 'tip', 'leyline'];
const ADDRESS = /^[a-zA-Z0-9]{14,90}$/;
export const holderMessage = (spell, height) => `sigil:${spell.name}:${height}`;
const enc = new TextEncoder();

export class SimChain {
  constructor(height = estimateHeight()) { this.height = height; this.minedAt = Date.now(); this.name = 'sim'; }
  tip() { return this.height; }
  feeRate() { return 3 + Math.round(13 * (1 + Math.sin(this.height / 3))); } // sat/vB, a slow tide
  mine(n = 1) { this.height += n; this.minedAt = Date.now(); return this.height; }
}

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body, (_, v) => (typeof v === 'bigint' ? v.toString() : v), 2), {
    status, headers: { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', ...headers },
  });
const fail = (status, error, extra = {}) => json({ error, ...extra }, status);

function big(v, field, dflt = 0n) {
  if (v === undefined || v === null || v === '') return dflt;
  if (!/^\d+$/.test(String(v))) throw new Error(`${field} must be a whole number`);
  return BigInt(v);
}

// ord inscription envelope: OP_FALSE OP_IF "ord" <tags...> OP_0 <body> OP_ENDIF
export function inscriptionEnvelope(contentType, body, metaprotocol, runeCommitment) {
  const bytes = typeof body === 'string' ? enc.encode(body) : body;
  const s = [0x00, 0x63];
  const push = (d) => {
    const n = d.length;
    if (n <= 75) s.push(n); else if (n <= 255) s.push(0x4c, n); else s.push(0x4d, n & 0xff, n >> 8);
    s.push(...d);
  };
  push(enc.encode('ord'));
  push([1]); push(enc.encode(contentType));
  if (metaprotocol) { push([7]); push(enc.encode(metaprotocol)); }
  // Tag 13 names the rune this inscription etches; its value is the commitment
  // push that ord looks for in the reveal input's tapscript.
  if (runeCommitment) { push([13]); push(runeCommitment); }
  s.push(0x00);
  for (let i = 0; i < bytes.length; i += 520) push(bytes.slice(i, i + 520));
  s.push(0x68);
  return Uint8Array.from(s);
}

// Everything needed to etch a spell, as bytes. Pure: the altar and the
// transaction builder (etch.js) both call it, so they can never disagree.
export function blueprint(input, tip) {
  const { name, spacers } = parseSpaced(input.rune ?? '');
  const min = minimumLength(tip);
  if (name.length < min) throw new Error(`at block ${tip} names need ${min}+ letters`);
  const school = input.school ?? 'oracle';
  if (!SCHOOLS[school]) throw new Error(`school must be one of ${Object.keys(SCHOOLS).join(', ')}`);
  const symbol = [...(input.symbol || '¤')][0];
  const divisibility = Number(input.divisibility ?? 0);
  if (!Number.isInteger(divisibility) || divisibility < 0 || divisibility > 38) throw new Error('divisibility must be 0-38');
  const premine = big(input.premine, 'premine');
  const amount = big(input.amount, 'amount', 1000n);
  const cap = big(input.cap, 'cap', 21000n);
  const price = Number(input.price ?? 21);
  if (!Number.isInteger(price) || price < 1 || price > 100000) throw new Error('price must be 1-100000 sats');
  const manaPer = big(input.manaPer, 'manaPer', amount);
  if (manaPer < 1n) throw new Error('manaPer must be at least 1');
  const prompt = String(input.prompt ?? '').slice(0, 2000);
  const feed = input.feed ?? 'fees';
  if (school === 'scry' && !FEEDS.includes(feed)) throw new Error(`feed must be one of ${FEEDS.join(', ')}`);
  if (school === 'oracle' && !prompt.trim()) throw new Error('an oracle needs an incantation (prompt)');
  const tide = Boolean(input.tide);

  // Mint opens in the etching block and stays open for a year of blocks.
  const etching = { name, spacers, symbol, divisibility, premine, turbo: true, terms: { amount, cap, offset: [0n, 52560n] } };
  const payload = encipher(etching);
  const script = runestoneScript(payload);
  const manifest = {
    p: 'sigil', op: 'bind', rune: spaced(name, spacers), school,
    ...(school === 'oracle' ? { prompt } : {}), ...(school === 'scry' ? { feed } : {}),
    price, tide, mana: { per: manaPer.toString(), calls: 1 }, split: SPLIT,
  };
  const commit = commitment(name);
  const envelope = inscriptionEnvelope('application/json', JSON.stringify(manifest), 'sigil', commit);
  return {
    fields: { name, spacers, symbol, divisibility, premine, amount, cap, manaPer, school, prompt, feed, price, tide },
    etching, payload, script, manifest, commitment: commit, envelope,
  };
}

export class Altar {
  constructor({ rootKey, lightning = new SimLightning(), chain = new SimChain(), oracle = null, sim = true, holders, adminToken = null, store = null, binder = null, network = null, ledger = null } = {}) {
    if (!rootKey) throw new Error('rootKey required');
    // binder: a ChainBinder. With one, spells come only from confirmed reveal
    // transactions (POST /api/bind) and off-chain etching is switched off.
    Object.assign(this, { rootKey, lightning, chain, oracle, sim, adminToken, store, binder, network, ledger });
    // ledger: shared create-only keys (BlobLedger) for altars that run as many
    // instances at once; spends are claimed there so none can be double-used.
    // Holder provider: { name, balance(spell, address) -> bigint, verify(address, sig, message) -> bool }.
    // Simulation reads the altar's own mint ledger and trusts any signature;
    // a real altar plugs in OrdHolders (ord balances + BIP-322), or has none.
    this.holders = holders !== undefined ? holders : sim ? {
      name: 'sim',
      balance: async (spell, address) => this.balance(spell.name, address),
      verify: async () => true,
    } : null;
    this.spells = new Map();
    this.balances = new Map(); // `${rune}|${address}` -> bigint
    this.mana = new Map();     // `${rune}|${address}` -> { block, used }
    this.tokens = new Map();   // paymentHash -> { uses, expires }
    this.echoes = [];          // recent calls, newest first
  }

  // ---------- etching ----------
  async etch(input) {
    const tip = this.chain.tip();
    const b = blueprint(input, tip);
    const { name, spacers, symbol, divisibility, premine, amount, cap, manaPer, school, prompt, feed, price, tide } = b.fields;
    const spell = this.install(b.fields, { etcher: String(input.etcher || 'bc1p…etcher'), etchedAt: tip });
    if (premine > 0n) this.credit(name, spell.etcher, premine);
    return {
      spell: this.view(spell),
      endpoint: `/s/${name}`,
      runestone: { script: toHex(b.script), payload: toHex(b.payload), bytes: b.script.length, decoded: decipher(b.script) },
      commitment: toHex(b.commitment),
      inscription: { manifest: b.manifest, envelope: toHex(b.envelope), bytes: b.envelope.length },
      reveal: 'Build the commit and reveal transactions with `node etch.js plan` (see README). The envelope already carries the rune commitment.',
    };
  }

  install(f, extra) {
    if (this.spells.has(f.name)) throw Object.assign(new Error(`${spaced(f.name, f.spacers)} is already bound`), { status: 409, code: 'already_bound' });
    const spell = {
      name: f.name, spacers: f.spacers, spaced: spaced(f.name, f.spacers), symbol: f.symbol, divisibility: f.divisibility,
      school: f.school, prompt: f.prompt, feed: f.feed, price: f.price, tide: f.tide, manaPer: f.manaPer,
      premine: f.premine, amount: f.amount, cap: f.cap, minted: 0n,
      calls: 0, revenue: { etcher: 0, hoard: 0, altar: 0 }, freeCalls: 0, ...extra,
    };
    this.spells.set(f.name, spell);
    return spell;
  }

  // Bind a spell from a confirmed reveal on Bitcoin (see chainbind.js).
  async bind(txid) {
    if (!this.binder) throw Object.assign(new Error('this altar binds spells by etching only'), { status: 501 });
    const r = await this.binder.inspect(txid);
    if (this.ledger) {
      const owner = await this.ledger.once(`spell/${r.fields.name}`, r.txid);
      if (owner !== r.txid) throw Object.assign(new Error(`${spaced(r.fields.name, r.fields.spacers)} is already bound to reveal ${owner}`), { status: 409, code: 'already_bound' });
    }
    if (this.spells.get(r.fields.name)?.txid === r.txid) return { spell: this.view(this.spells.get(r.fields.name)), endpoint: `/s/${r.fields.name}`, already: true };
    const spell = this.install(r.fields, { etcher: r.etcher, etchedAt: r.height, id: r.id, txid: r.txid, ordChecked: r.ordChecked });
    await this.persist();
    return { spell: this.view(spell), endpoint: `/s/${spell.name}`, id: r.id, txid: r.txid, etcher: r.etcher, ordChecked: r.ordChecked };
  }

  // ---------- persistence ----------
  // Everything that must survive a restart, as plain JSON (bigints tagged).
  snapshot() {
    const now = Date.now();
    return {
      v: 1,
      spells: [...this.spells.values()],
      balances: [...this.balances.entries()],
      mana: [...this.mana.entries()],
      // Expired macaroons are refused anyway, so their spend records can go.
      tokens: [...this.tokens.entries()].filter(([, t]) => !t.expires || t.expires > now),
      echoes: this.echoes,
    };
  }

  restore(data) {
    if (!data || data.v !== 1) return false;
    // Update spell objects in place: a request in flight may hold a reference
    // to one (and bump its counters) while a newer snapshot is applied.
    const next = new Map();
    for (const s of data.spells ?? []) {
      const cur = this.spells.get(s.name);
      next.set(s.name, cur ? Object.assign(cur, s) : s);
    }
    this.spells = next;
    this.balances = new Map(data.balances ?? []);
    this.mana = new Map(data.mana ?? []);
    this.tokens = new Map(data.tokens ?? []);
    this.echoes = data.echoes ?? [];
    return true;
  }

  async persist() {
    if (this.store) await this.store.save(this.snapshot());
  }

  credit(name, address, amt) {
    const k = `${name}|${address}`;
    this.balances.set(k, (this.balances.get(k) ?? 0n) + amt);
  }

  mint(runeInput, address) {
    const spell = this.find(runeInput);
    if (!address) throw new Error('address required');
    const tip = this.chain.tip();
    if (spell.minted >= spell.cap) throw new Error('mint cap reached');
    if (tip < spell.etchedAt) throw new Error('mint not open yet');
    spell.minted += 1n;
    this.credit(spell.name, address, spell.amount);
    return { rune: spell.spaced, address, balance: this.balance(spell.name, address), minted: spell.minted, cap: spell.cap };
  }

  balance(name, address) { return this.balances.get(`${name}|${address}`) ?? 0n; }

  find(runeInput) {
    const { name } = parseSpaced(decodeURIComponent(String(runeInput)));
    const spell = this.spells.get(name);
    if (!spell) throw Object.assign(new Error(`no spell bound to ${name}`), { status: 404 });
    return spell;
  }

  price(spell) {
    if (!spell.tide) return spell.price;
    return Math.ceil(spell.price * Math.max(1, this.chain.feeRate() / 10));
  }

  async manaFor(spell, address) {
    const held = await this.holders.balance(spell, address);
    const per = Number(held / spell.manaPer);
    const tip = this.chain.tip();
    const m = this.mana.get(`${spell.name}|${address}`);
    const used = m && m.block === tip ? m.used : 0;
    return { held, perBlock: per, left: Math.max(0, per - used), block: tip };
  }

  view(spell) {
    const holders = [...this.balances.entries()].filter(([k, v]) => k.startsWith(spell.name + '|') && v > 0n).length;
    return {
      rune: spell.spaced, name: spell.name, symbol: spell.symbol, school: spell.school,
      ...(spell.school === 'oracle' ? { prompt: spell.prompt } : {}), ...(spell.school === 'scry' ? { feed: spell.feed } : {}),
      price: this.price(spell), basePrice: spell.price, tide: spell.tide,
      mana: `hold ${spell.manaPer} ${spell.symbol} for 1 free call every block`,
      supply: { premine: spell.premine, amount: spell.amount, cap: spell.cap, minted: spell.minted },
      etchedAt: spell.etchedAt, ...(spell.txid ? { id: spell.id, txid: spell.txid, etcher: spell.etcher } : {}), calls: spell.calls, freeCalls: spell.freeCalls, revenue: spell.revenue, holders,
    };
  }

  // ---------- casting ----------
  async cast(spell, input, caller) {
    const tip = this.chain.tip();
    if (spell.school === 'scry') {
      if (spell.feed === 'tip') return { height: tip, minimumNameLength: minimumLength(tip) };
      if (spell.feed === 'fees') {
        const r = this.chain.feeRate();
        return { feeRate: r, unit: 'sat/vB', mood: r < 8 ? 'low tide: etch now' : r < 20 ? 'steady' : 'storm: wait' };
      }
      return { leyline: [...this.spells.values()].sort((a, b) => b.calls - a.calls).slice(0, 5).map((s) => ({ rune: s.spaced, calls: s.calls, sats: s.revenue.etcher + s.revenue.hoard + s.revenue.altar })) };
    }
    if (spell.school === 'omen') {
      const h = hex(await sha256(`${tip}|${spell.name}|${input}|${caller}`));
      const roll = parseInt(h.slice(0, 8), 16);
      return { block: tip, seed: h, d20: (roll % 20) + 1, lot: ['fortune', 'patience', 'peril', 'silence', 'harvest', 'the void'][roll % 6] };
    }
    const question = String(input ?? '').slice(0, 2000);
    if (this.oracle) {
      const answer = await this.oracle({ system: spell.prompt, input: question, rune: spell.spaced });
      return { answer, model: 'live' };
    }
    return {
      answer: `The oracle sleeps (no model bound on this altar). Asked "${question || '…'}", under the incantation: "${spell.prompt.slice(0, 160)}"`,
      model: 'offline',
    };
  }

  async challenge(spell, calls = 1) {
    const sats = this.price(spell) * calls;
    const { invoice, paymentHash } = await this.lightning.createInvoice(sats, `${spell.spaced} ×${calls}`);
    const macaroon = await mintMacaroon(this.rootKey, {
      paymentHash,
      caveats: [`rune=${spell.name}`, `calls=${calls}`, `sats=${sats}`, `expires=${Date.now() + 3600_000}`],
    });
    return { sats, invoice, macaroon };
  }

  async invoke(spell, request, input) {
    // A real-money altar never sells an answer it cannot give.
    if (spell.school === 'oracle' && !this.oracle && !this.sim) return fail(503, 'oracle_offline', { detail: 'this altar has no model bound (ANTHROPIC_API_KEY); oracle spells are paused, so nothing is charged' });
    const auth = request.headers.get('authorization') ?? '';
    const caller = auth.split(/\s+/)[1]?.slice(0, 24) ?? 'anon';
    let path;
    if (/^L402\s/i.test(auth)) {
      let v;
      try { v = await verifyL402(this.rootKey, auth); } catch (e) { return fail(401, 'invalid_l402', { detail: e.message }); }
      if (v.caveats.rune !== spell.name) return fail(401, 'invalid_l402', { detail: `token is bound to ${v.caveats.rune}` });
      let used = this.tokens.get(v.paymentHash)?.uses ?? 0;
      const allowed = Number(v.caveats.calls ?? 1);
      if (this.ledger) {
        // The ledger is the authority: claim the next free call slot of this token.
        const claimed = await this.ledger.claim(`l402/${v.paymentHash}`, allowed, used);
        if (claimed < 0) return fail(401, 'token_spent', { detail: `all ${allowed} calls used` });
        used = claimed;
      }
      if (used >= allowed) return fail(401, 'token_spent', { detail: `all ${allowed} calls used` });
      this.tokens.set(v.paymentHash, { uses: used + 1, expires: Number(v.caveats.expires ?? 0) });
      if (used === 0) {
        const sats = Number(v.caveats.sats ?? 0);
        const hoard = Math.floor((sats * SPLIT.hoard) / 100), altar = Math.floor((sats * SPLIT.altar) / 100);
        spell.revenue.hoard += hoard; spell.revenue.altar += altar; spell.revenue.etcher += sats - hoard - altar;
      }
      await this.persist();
      path = { via: 'l402', callsLeft: allowed - used - 1 };
    } else if (/^Rune\s/i.test(auth)) {
      const address = auth.split(/\s+/)[1];
      const sig = request.headers.get('x-rune-signature') ?? '';
      const tip = this.chain.tip();
      if (!this.holders) return fail(501, 'holders_unavailable', { detail: 'this altar has no Runes indexer (set ORD_URL); pay with L402 instead' });
      if (!ADDRESS.test(address ?? '')) return fail(400, 'bad_address');
      // A signature is good for the block it names and the two before, so it
      // survives a block arriving mid-request but can't be hoarded.
      let signed = false;
      for (const h of [tip, tip - 1, tip - 2]) {
        if (await this.holders.verify(address, sig, holderMessage(spell, h))) { signed = true; break; }
      }
      if (!signed) return fail(401, 'bad_signature', { sign: holderMessage(spell, tip), how: 'BIP-322 signature (base64) of this exact text, from the holding address' });
      let m;
      try { m = await this.manaFor(spell, address); } catch (e) { return fail(502, 'indexer_unavailable', { detail: e.message }); }
      if (m.left < 1) return this.paywall(spell, m.perBlock ? `mana spent for block ${tip}; refills next block` : `no ${spell.symbol} held by ${address}`);
      const k = `${spell.name}|${address}`;
      const cur = this.mana.get(k);
      if (this.ledger && (await this.ledger.claim(`mana/${spell.name}/${address}/${tip}`, m.perBlock, cur && cur.block === tip ? cur.used : 0)) < 0) {
        return this.paywall(spell, `mana spent for block ${tip}; refills next block`);
      }
      this.mana.set(k, { block: tip, used: cur && cur.block === tip ? cur.used + 1 : 1 });
      spell.freeCalls++;
      await this.persist();
      path = { via: 'mana', manaLeft: m.left - 1, refillsAt: tip + 1 };
    } else {
      return this.paywall(spell, null, Number(new URL(request.url).searchParams.get('calls') ?? 1));
    }
    spell.calls++;
    const result = await this.cast(spell, input, caller);
    this.echoes.unshift({ rune: spell.spaced, symbol: spell.symbol, via: path.via, sats: path.via === 'l402' ? this.price(spell) : 0, block: this.chain.tip(), at: Date.now() });
    this.echoes.length = Math.min(this.echoes.length, 40);
    await this.persist();
    return json({ rune: spell.spaced, school: spell.school, ...path, result });
  }

  async paywall(spell, reason, calls = 1) {
    calls = Math.min(Math.max(1, Math.floor(calls) || 1), 100);
    const c = await this.challenge(spell, calls);
    return json({
      error: 'payment_required', rune: spell.spaced, reason,
      price: { sats: c.sats, perCall: this.price(spell), calls, tide: spell.tide ? `${this.chain.feeRate()} sat/vB` : null },
      pay: { invoice: c.invoice, macaroon: c.macaroon, then: 'Authorization: L402 <macaroon>:<preimage>' },
      hold: { rule: `hold ${spell.manaPer} ${spell.symbol} = 1 free call per block`, then: 'Authorization: Rune <address> + X-Rune-Signature: BIP-322 sig of sigil:<RUNE>:<tip>' },
    }, 402, {
      'www-authenticate': `L402 macaroon="${c.macaroon}", invoice="${c.invoice}"`,
      'x-sigil-price': String(c.sats),
      'x-sigil-mana': `${spell.manaPer} ${spell.name}/call/block`,
    });
  }

  // For people paying from a phone wallet: whoever holds the macaroon can ask
  // whether its invoice settled and collect the preimage the node recorded.
  async settle(macaroon) {
    if (typeof macaroon !== 'string' || !macaroon) throw new Error('macaroon required');
    let v;
    try { v = await verifyMacaroon(this.rootKey, macaroon); } catch (e) { throw Object.assign(e, { status: 401 }); }
    const r = await this.lightning.lookup(v.paymentHash);
    if (!r.settled) return { settled: false, paymentHash: v.paymentHash };
    if (!r.preimage) return { settled: true, paymentHash: v.paymentHash, note: 'paid; this backend does not expose preimages, so copy it from your wallet' };
    return { settled: true, paymentHash: v.paymentHash, preimage: r.preimage, authorization: `L402 ${macaroon}:${r.preimage}` };
  }

  // ---------- MCP (JSON-RPC over HTTP) ----------
  async mcp(request) {
    const msg = await request.json().catch(() => null);
    if (!msg || msg.jsonrpc !== '2.0') return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }, 400);
    const reply = (result) => json({ jsonrpc: '2.0', id: msg.id, result });
    if (msg.method?.startsWith('notifications/')) return new Response(null, { status: 202 });
    if (msg.method === 'initialize') {
      return reply({ protocolVersion: '2025-06-18', capabilities: { tools: { listChanged: true } }, serverInfo: { name: 'sigil-altar', version: '0.1.0' } });
    }
    if (msg.method === 'tools/list') {
      return reply({ tools: [...this.spells.values()].map((s) => ({
        name: s.name.toLowerCase(),
        description: `${s.spaced} ${s.symbol} (${s.school}). ${this.price(s)} sats/call or hold ${s.manaPer} for 1 free call per block. ${s.school === 'oracle' ? s.prompt.slice(0, 140) : SCHOOLS[s.school]}`,
        inputSchema: { type: 'object', properties: { input: { type: 'string' } } },
      })) });
    }
    if (msg.method === 'tools/call') {
      let spell;
      try { spell = this.find(String(msg.params?.name ?? '').toUpperCase()); } catch (e) { return json({ jsonrpc: '2.0', id: msg.id, error: { code: -32602, message: e.message } }); }
      const res = await this.invoke(spell, request, msg.params?.arguments?.input ?? '');
      const body = await res.json();
      return reply({ content: [{ type: 'text', text: JSON.stringify(body) }], isError: res.status !== 200, ...(res.status === 402 ? { _meta: { l402: body.pay } } : {}) });
    }
    return json({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `unknown method ${msg.method}` } });
  }

  // ---------- router ----------
  async handle(request) {
    const url = new URL(request.url);
    const p = url.pathname;
    const body = async () => (request.method === 'POST' ? await request.json().catch(() => ({})) : {});
    try {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, x-rune-signature', 'access-control-expose-headers': 'www-authenticate, x-sigil-price, x-sigil-mana' } });
      if (p === '/api/state') {
        const tip = this.chain.tip();
        return json({ sim: this.sim, network: this.network ?? (this.sim ? 'sim' : null), bindByTx: Boolean(this.binder), oracle: Boolean(this.oracle), lightning: { backend: this.lightning.name ?? 'custom', simulated: Boolean(this.lightning.simulated), billing: this.lightning.name !== 'none' }, chain: this.chain.name ?? 'sim', etchNeedsAdmin: Boolean(this.adminToken), holders: this.holders?.name ?? null, tip, feeRate: this.chain.feeRate(), minimumNameLength: minimumLength(tip), split: SPLIT, schools: SCHOOLS, spells: [...this.spells.values()].map((s) => this.view(s)), echoes: this.echoes });
      }
      if (p === '/api/bind' && request.method === 'POST') return json(await this.bind((await body()).txid), 201);
      if (p === '/api/etch' && request.method === 'POST') {
        if (this.binder) return fail(405, 'etch_on_chain', { detail: `this altar binds spells from ${this.network} etchings: build them with etch.js, then POST /api/bind {"txid": "<reveal txid>"}` });
        if (this.adminToken && request.headers.get('authorization') !== `Bearer ${this.adminToken}`) return fail(401, 'admin_only', { detail: 'etching on this altar needs Authorization: Bearer <SIGIL_ADMIN_TOKEN>' });
        const etched = await this.etch(await body());
        await this.persist();
        return json(etched, 201);
      }
      if (this.sim && this.holders?.name === 'sim' && p === '/api/mint' && request.method === 'POST') { const b = await body(); const r = this.mint(b.rune, b.address); await this.persist(); return json(r); }
      if (p === '/api/balance') {
        if (!this.holders) return fail(501, 'holders_unavailable');
        const s = this.find(url.searchParams.get('rune'));
        const a = url.searchParams.get('address');
        if (!ADDRESS.test(a ?? '')) return fail(400, 'bad_address');
        let mana;
        try { mana = await this.manaFor(s, a); } catch (e) { return fail(502, 'indexer_unavailable', { detail: e.message }); }
        return json({ rune: s.spaced, address: a, balance: mana.held, mana, sign: holderMessage(s, this.chain.tip()), source: this.holders.name });
      }
      if (this.sim && this.chain.mine && p === '/api/mine' && request.method === 'POST') return json({ tip: this.chain.mine(), feeRate: this.chain.feeRate() });
      if (this.lightning.pay && p === '/api/pay' && request.method === 'POST') return json(await this.lightning.pay((await body()).invoice));
      if (p === '/api/settle' && request.method === 'POST') return json(await this.settle((await body()).macaroon));
      if (p === '/mcp' && request.method === 'POST') return await this.mcp(request);
      const m = /^\/s\/([^/]+)(\/manifest)?$/.exec(p);
      if (m) {
        const spell = this.find(m[1]);
        if (m[2]) return json(this.view(spell));
        const input = request.method === 'POST' ? (await body()).input : url.searchParams.get('q');
        return await this.invoke(spell, request, input ?? ''); // await, so a throw lands in the catch below
      }
      return fail(404, 'not_found');
    } catch (e) {
      return fail(e.status ?? 400, e.code ?? 'bad_request', { detail: e.message });
    }
  }
}

// Sample spells for a fresh altar (simulation only).
export async function seed(altar) {
  const tip = altar.chain.tip();
  const spells = [
    { rune: 'FEE•WHISPERER', symbol: '≋', school: 'scry', feed: 'fees', price: 3, tide: true, amount: '500', manaPer: '500' },
    { rune: 'MEMPOOL•ORACLE', symbol: 'ᛟ', school: 'oracle', price: 21, amount: '1000', manaPer: '2000',
      prompt: 'You are an oracle that lives in the Bitcoin mempool. Answer in two sentences, plainly, then give one cryptic line.' },
    { rune: 'BLOCK•OMENS', symbol: 'ᚱ', school: 'omen', price: 1, amount: '100', manaPer: '100' },
    { rune: 'THE•LEYLINE', symbol: 'ᛝ', school: 'scry', feed: 'leyline', price: 2, amount: '250', manaPer: '250' },
  ];
  for (const s of spells) {
    if (s.rune.replace(/•/g, '').length >= minimumLength(tip)) await altar.etch({ ...s, etcher: 'bc1p…sample' });
  }
}
