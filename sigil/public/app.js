import { parseSpaced, encipher, runestoneScript, minimumLength, toHex, decodeVarint, TAG } from './lib/runes.js';
import { Altar, seed } from './lib/altar.js';
import { randomBytes, hex } from './lib/l402.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const WALLET = 'bc1qsampleholder7k3';
const TAGNAME = Object.fromEntries(Object.entries(TAG).map(([k, v]) => [String(v), k]));

let local = null; // in-page altar when no server answers
let state = null;
let challenge = null;

async function api(path, init = {}) {
  const res = local ? await local.handle(new Request(`http://altar${path}`, init)) : await fetch(path, init);
  const body = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, body };
}
const post = (b, headers = {}) => ({ method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(b) });

async function boot() {
  try {
    if (!/^https?:$/.test(location.protocol)) throw 0;
    const r = await fetch('/api/state', { cache: 'no-store' });
    if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) throw 0;
    const st = await r.clone().json();
    $('mode').textContent = st.lightning.simulated ? 'live altar · simulated Lightning' : `live altar · ${st.lightning.backend} · real sats`;
  } catch {
    local = new Altar({ rootKey: hex(randomBytes(32)) });
    await seed(local);
    await sampleTraffic();
    $('mode').textContent = 'simulation in your browser';
  }
  await refresh();
  preview();
  setInterval(async () => { if (local) await api('/api/mine', { method: 'POST' }); refresh(); }, local ? 90000 : 8000);
}

// A little sample activity so the altar does not open empty (simulation only).
async function sampleTraffic() {
  const plan = [['FEEWHISPERER', 3], ['MEMPOOLORACLE', 2], ['BLOCKOMENS', 4], ['THELEYLINE', 1]];
  for (const [name, n] of plan) {
    if (!local.spells.has(name)) continue;
    for (let i = 0; i < n; i++) {
      const w = await api(`/s/${name}`);
      const { preimage } = (await api('/api/pay', post({ invoice: w.body.pay.invoice }))).body;
      await api(`/s/${name}?q=sample`, { headers: { authorization: `L402 ${w.body.pay.macaroon}:${preimage}` } });
    }
    local.mint(name, `bc1qsample${name.length}`);
  }
}

async function refresh() {
  const r = await api('/api/state');
  if (r.status !== 200) return;
  state = r.body;
  const real = !state.lightning.simulated;
  $('b-pay').textContent = real ? 'Show invoice' : 'Pay invoice';
  $('b-mint').hidden = !(state.sim && state.holders === 'sim');
  $('b-mine').hidden = !state.sim;
  $('b-hold').hidden = !state.holders;
  $('holder').hidden = state.holders !== 'ord';
  $('h-unisat').hidden = !window.unisat;
  $('w-admin').hidden = !state.etchNeedsAdmin;
  $('tip').textContent = state.tip.toLocaleString();
  $('fee').textContent = state.feeRate;
  $('minlen').textContent = `· ${state.minimumNameLength}+ letters at this block`;
  $('split').textContent = `${state.split.etcher}% etcher, ${state.split.hoard}% holders, ${state.split.altar}% altar`;
  const sel = $('c-spell'), cur = sel.value;
  sel.innerHTML = state.spells.map((s) => `<option value="${esc(s.name)}">${esc(s.symbol)} ${esc(s.rune)} (${esc(s.price)} sats)</option>`).join('');
  if (cur && state.spells.some((s) => s.name === cur)) sel.value = cur;
  $('grid').innerHTML = state.spells.map(card).join('');
  $('echoes').innerHTML = state.echoes.length
    ? state.echoes.slice(0, 16).map((e) => `<li><span class="g">${esc(e.symbol)}</span><span>${esc(e.rune)}</span><span class="v">${e.via === 'l402' ? `${esc(e.sats)} sats` : 'mana'} · #${esc(e.block)}</span></li>`).join('')
    : '<li>No casts yet. Call a spell above.</li>';
  walletLine();
}

function card(s) {
  const r = s.revenue, total = r.etcher + r.hoard + r.altar || 1;
  const what = s.school === 'oracle' ? s.prompt : s.school === 'scry' ? `Feed: ${s.feed}` : 'Block-seeded lots and a d20';
  return `<article class="card">
    <div class="glyph">${esc(s.symbol)}</div>
    <h3>${esc(s.rune)}</h3>
    <div class="meta"><span class="school">${esc(s.school)}</span><span><b>${esc(s.price)}</b> sats/call${s.tide ? ' (tidal)' : ''}</span><span><b>${esc(s.calls)}</b> calls</span><span><b>${esc(s.holders)}</b> holders</span></div>
    <p class="note">${esc(what.slice(0, 120))}</p>
    <div class="split" title="Revenue split"><i style="width:${(r.etcher / total) * 100}%"></i><i style="width:${(r.hoard / total) * 100}%"></i><i style="width:${(r.altar / total) * 100}%"></i></div>
    <div class="meta"><span>Earned <b>${esc(r.etcher + r.hoard + r.altar)}</b> sats</span><span>Minted ${esc(s.supply.minted)} of ${esc(s.supply.cap)}</span></div>
    <button type="button" data-cast="${esc(s.name)}">Cast it</button>
  </article>`;
}

// ---------- the stone ----------
function drawStone(name, spacers, symbol, hexStr) {
  const words = [];
  let w = '';
  for (let i = 0; i < name.length; i++) { w += name[i]; if (spacers & (1 << i)) { words.push(w); w = ''; } }
  if (w) words.push(w);
  const longest = Math.max(...words.map((x) => x.length), 1);
  const fs = Math.min(44, 200 / (longest * 0.78));
  const lh = fs * 1.15;
  const y0 = 300 - ((words.length - 1) * lh) / 2;
  let band = '';
  while (band.length < 420) band += hexStr + ' ✦ ';
  const outline = 'M62,520 C48,380 56,205 102,112 C142,38 282,30 330,102 C376,172 374,380 362,520 Z';
  $('stone').innerHTML = `
    <defs><clipPath id="sc"><path d="${outline}"/></clipPath></defs>
    <ellipse cx="250" cy="526" rx="190" ry="18" fill="var(--stone-d)" opacity=".45"/>
    <path d="M0,526 Q210,512 420,528 L420,560 L0,560 Z" fill="var(--bg2)"/>
    <path d="${outline}" fill="var(--stone)"/>
    <g clip-path="url(#sc)">
      <path d="M300,20 C350,120 340,360 330,560 L420,560 L420,0 Z" fill="var(--stone-d)" opacity=".7"/>
      <path d="M40,560 C40,380 52,200 102,112 C120,80 140,60 160,48" fill="none" stroke="var(--stone-l)" stroke-width="10" opacity=".8"/>
      <circle cx="120" cy="420" r="3" fill="var(--stone-d)"/><circle cx="290" cy="200" r="2" fill="var(--stone-l)"/><circle cx="160" cy="470" r="2" fill="var(--stone-d)"/>
    </g>
    <path id="band" d="M92,508 C84,380 90,222 126,138 C160,74 262,66 300,126 C336,186 338,380 332,508" fill="none" stroke="var(--ochre)" stroke-width="22" stroke-linecap="round" opacity=".9"/>
    <text font-family="IBM Plex Mono, monospace" font-size="10.5" fill="#fff" dy="3.6"><textPath href="#band">${esc(band)}</textPath></text>
    <text x="211" y="${y0 - fs - 40 + 2}" text-anchor="middle" font-family="Cinzel, serif" font-size="64" font-weight="800" fill="var(--stone-l)">${esc(symbol)}</text>
    <text x="210" y="${y0 - fs - 40}" text-anchor="middle" font-family="Cinzel, serif" font-size="64" font-weight="800" fill="var(--ochre)">${esc(symbol)}</text>
    ${words.map((x, i) => `
      <text x="211.5" y="${y0 + i * lh + 1.5}" text-anchor="middle" font-family="Cinzel, serif" font-weight="800" font-size="${fs}" fill="var(--stone-l)">${esc(x)}</text>
      <text class="carve" x="210" y="${y0 + i * lh}" text-anchor="middle" font-family="Cinzel, serif" font-weight="800" font-size="${fs}" fill="var(--ink)">${esc(x)}</text>`).join('')}`;
}

function prettyHex(bytes) {
  const out = [`<span class="op">6a</span> <span class="op">5d</span> <span class="op">${toHex(bytes.slice(2, 3))}</span>`];
  const p = bytes.slice(3);
  let i = 0;
  while (i < p.length) {
    const s = i;
    const [tag, j] = decodeVarint(p, i);
    const [, k] = decodeVarint(p, j);
    out.push(`<span class="tag" title="${esc(TAGNAME[String(tag)] ?? 'tag ' + tag)}">${toHex(p.slice(s, j))}</span>${toHex(p.slice(j, k))}`);
    i = k;
  }
  return out.join(' ');
}

function form() {
  return {
    rune: $('f-rune').value, symbol: $('f-symbol').value, school: $('f-school').value, prompt: $('f-prompt').value,
    feed: $('f-feed').value, price: Number($('f-price').value), amount: $('f-amount').value.trim(), cap: $('f-cap').value.trim(),
    manaPer: $('f-mana').value.trim(), tide: $('f-tide').checked, etcher: WALLET,
  };
}

function preview() {
  const f = form();
  $('w-prompt').hidden = f.school !== 'oracle';
  $('w-feed').hidden = f.school !== 'scry';
  try {
    const { name, spacers } = parseSpaced(f.rune);
    const tip = state?.tip ?? 0;
    const sym = [...(f.symbol || '¤')][0];
    const payload = encipher({ name, spacers, symbol: sym, turbo: true, terms: { amount: BigInt(f.amount || 0), cap: BigInt(f.cap || 0), offset: [0n, 52560n] } });
    const script = runestoneScript(payload);
    drawStone(name, spacers, sym, toHex(script));
    $('hex').innerHTML = prettyHex(script);
    $('bytecount').textContent = `${script.length} bytes · OP_RETURN OP_13 then tag/value varints`;
    $('decoded').textContent = `Rune value ${name.length < minimumLength(tip) ? '(too short to etch yet) ' : ''}encodes ${name}; spacers bitmask ${spacers}; mint ${f.amount} per mint, cap ${f.cap}, open for 52,560 blocks.`;
    $('etch-err').textContent = name.length < minimumLength(tip) ? `At block ${tip} a name needs ${minimumLength(tip)} or more letters.` : '';
  } catch (e) {
    $('etch-err').textContent = e.message;
  }
}

// ---------- the rite ----------
function log(title, status, detail, answer) {
  const li = document.createElement('li');
  if (status === 402) li.className = 's402';
  li.innerHTML = `<div class="h"><span class="st">${esc(status)}</span><span>${esc(title)}</span></div>${answer ? `<p class="answer">${esc(answer)}</p>` : ''}${detail ? `<pre>${esc(detail)}</pre>` : ''}`;
  $('log').prepend(li);
}
const spell = () => $('c-spell').value;
const short = (s, n = 46) => (s.length > n ? s.slice(0, n) + '…' : s);

function answerOf(result) {
  if (!result) return '';
  if (result.answer) return result.answer;
  if (result.feeRate) return `${result.feeRate} sat/vB. ${result.mood}.`;
  if (result.d20) return `Block ${result.block} casts a ${result.d20} on the d20. Your lot: ${result.lot}.`;
  if (result.height) return `Tip ${result.height}; names need ${result.minimumNameLength}+ letters.`;
  if (result.leyline) return result.leyline.map((l) => `${l.rune}: ${l.calls} calls`).join(' · ');
  return JSON.stringify(result);
}

async function call() {
  const q = encodeURIComponent($('c-input').value);
  const r = await api(`/s/${spell()}?q=${q}`);
  if (r.status === 402) {
    challenge = { ...r.body.pay, name: spell(), q, sats: r.body.price.sats };
    log(`GET /s/${spell()}: payment required, ${r.body.price.sats} sats`, 402,
      `WWW-Authenticate: L402 macaroon="${short(r.body.pay.macaroon)}", invoice="${r.body.pay.invoice}"\nOr ${r.body.hold.rule}`);
    $('b-pay').disabled = false; $('b-retry').disabled = true;
  } else log(`GET /s/${spell()}`, r.status, JSON.stringify(r.body, null, 2));
}

let poller = null;
async function qrSvg(text) {
  if (!window.qrcode) {
    await new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = 'lib/vendor/qrcode.js'; // qrcode-generator 1.4.4, MIT
      s.onload = ok; s.onerror = no; document.head.append(s);
    });
  }
  const q = window.qrcode(0, 'M');
  q.addData(text.toUpperCase(), 'Alphanumeric');
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

async function showInvoice() {
  const c = challenge;
  const li = document.createElement('li');
  li.className = 's402 invoice';
  li.innerHTML = `<div class="h"><span class="st">invoice</span><span>Pay ${esc(c.sats)} sats from any Lightning wallet</span></div>
    <div class="inv"><div class="qr">Loading QR…</div><div>
      <p class="mono inv-text">${esc(c.invoice)}</p>
      <div class="btns"><a class="btn" href="lightning:${esc(c.invoice)}">Open in wallet</a><button class="ghost" type="button" data-copy>Copy invoice</button></div>
      <p class="note" data-status>Waiting for payment…</p>
      <label class="note">Wallet shows the preimage but this node doesn't share it? Paste it here<input data-pre spellcheck="false" placeholder="64 hex characters"></label>
    </div></div>`;
  $('log').prepend(li);
  qrSvg(c.invoice).then((svg) => (li.querySelector('.qr').innerHTML = svg)).catch(() => (li.querySelector('.qr').textContent = 'QR unavailable; copy the invoice instead.'));
  li.querySelector('[data-copy]').addEventListener('click', async (e) => {
    try { await navigator.clipboard.writeText(c.invoice); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Copy blocked'; }
  });
  li.querySelector('[data-pre]').addEventListener('input', (e) => {
    const v = e.target.value.trim().toLowerCase();
    if (/^[0-9a-f]{64}$/.test(v)) { c.preimage = v; $('b-retry').disabled = false; li.querySelector('[data-status]').textContent = 'Preimage entered. Call with token.'; }
  });
  clearInterval(poller);
  const started = Date.now();
  poller = setInterval(async () => {
    if (challenge !== c || Date.now() - started > 3600_000) return clearInterval(poller);
    const r = await api('/api/settle', post({ macaroon: c.macaroon }));
    if (r.status !== 200 || !r.body.settled) return;
    clearInterval(poller);
    const status = li.querySelector('[data-status]');
    if (r.body.preimage) {
      c.preimage = r.body.preimage;
      status.textContent = `Paid. Preimage ${r.body.preimage.slice(0, 16)}… received.`;
      $('b-retry').disabled = false;
      retry();
    } else status.textContent = r.body.note;
  }, 2000);
}

async function pay() {
  if (!challenge) return;
  if (!state.lightning.simulated) { $('b-pay').disabled = true; return showInvoice(); }
  const r = await api('/api/pay', post({ invoice: challenge.invoice }));
  if (r.status !== 200) return log('Wallet could not pay', r.status, JSON.stringify(r.body));
  challenge.preimage = r.body.preimage;
  log(`Wallet paid ${r.body.sats} sats over Lightning`, 'paid', `preimage ${r.body.preimage}\nsha256(preimage) is the payment hash inside the macaroon`);
  $('b-pay').disabled = true; $('b-retry').disabled = false;
}

async function retry() {
  if (!challenge?.preimage) return;
  const r = await api(`/s/${challenge.name}?q=${challenge.q}`, { headers: { authorization: `L402 ${challenge.macaroon}:${challenge.preimage}` } });
  log(`GET /s/${challenge.name} with Authorization: L402 …`, r.status, r.status === 200 ? `via ${r.body.via}, ${r.body.callsLeft} calls left on this token` : JSON.stringify(r.body), r.status === 200 ? answerOf(r.body.result) : '');
  $('b-retry').disabled = true;
  refresh();
}

async function mint() {
  const r = await api('/api/mint', post({ rune: spell(), address: WALLET }));
  log(r.status === 200 ? `Minted ${r.body.rune} to ${WALLET}` : 'Mint failed', r.status, r.status === 200 ? `balance ${r.body.balance} · minted ${r.body.minted} of ${r.body.cap}` : r.body.detail);
  refresh();
}

const holderAddr = () => (state?.holders === 'ord' ? $('h-addr').value.trim() : WALLET);

async function hold() {
  const real = state?.holders === 'ord';
  const address = holderAddr(), sig = real ? $('h-sig').value.trim() : 'sim';
  if (real && (!address || !sig)) return log('Enter your address and a BIP-322 signature of the text shown', 'holder');
  const r = await api(`/s/${spell()}?q=${encodeURIComponent($('c-input').value)}`, { headers: { authorization: `Rune ${address}`, 'x-rune-signature': sig } });
  if (r.status === 200) log(`Cast as holder: free, ${r.body.manaLeft} mana left this block`, 200, `Authorization: Rune ${address}\nX-Rune-Signature: ${real ? short(sig, 32) : '<BIP-322 signature, simulated>'}`, answerOf(r.body.result));
  else if (r.status === 401 && r.body.sign) { log('Signature not accepted. Sign the new text below and try again', 401, `sign exactly: ${r.body.sign}`); walletLine(); }
  else log(`Holder cast refused: ${r.body.reason ?? r.body.detail ?? ''}`, r.status, r.status === 402 ? (state.sim && state.holders === 'sim' ? 'Mint the rune, or mine a block to refill mana.' : 'Hold more of this rune, or wait for the next block to refill mana.') : JSON.stringify(r.body));
  refresh();
}

async function mine() {
  const r = await api('/api/mine', { method: 'POST' });
  if (r.status !== 200) return log('Mining is only available on a simulation altar', r.status);
  log(`Block ${r.body.tip} mined. Mana refilled; fee rate now ${r.body.feeRate} sat/vB`, 'block');
  refresh();
}

async function walletLine() {
  if (!spell()) return;
  if (!state?.holders) { $('wallet').textContent = 'Real sats: invoices come from this altar\'s Lightning node. Holder casts are off until the altar connects an ord indexer.'; return; }
  const address = holderAddr();
  if (state.holders === 'ord') {
    try { localStorage.setItem('sigil-holder', address); } catch {}
    $('h-msg').textContent = `sigil:${spell()}:${state.tip}`;
    if (!address) { $('wallet').textContent = 'Holders cast free: enter the address that holds this rune.'; return; }
  }
  const r = await api(`/api/balance?rune=${spell()}&address=${encodeURIComponent(address)}`);
  if (r.status === 200) {
    if (r.body.sign) $('h-msg').textContent = r.body.sign;
    $('wallet').textContent = `${address} holds ${r.body.balance} of this rune${state.holders === 'ord' ? ' (from ord)' : ''}: ${r.body.mana.left} of ${r.body.mana.perBlock} free casts left in block ${r.body.mana.block}.`;
  } else $('wallet').textContent = r.body?.detail ?? (r.body?.error === 'bad_address' ? 'That does not look like a Bitcoin address.' : 'Balance unavailable.');
}

{
  for (const id of ['f-rune', 'f-symbol', 'f-school', 'f-amount', 'f-cap']) $(id).addEventListener('input', preview);
  $('etch').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('etch-btn').disabled = true;
    const token = $('f-admin').value.trim();
    const r = await api('/api/etch', post(form(), token ? { authorization: `Bearer ${token}` } : {}));
    $('etch-btn').disabled = false;
    if (r.status !== 201) { $('etch-err').textContent = r.body?.detail ?? 'Etching failed'; return; }
    $('etch-err').textContent = '';
    await refresh();
    $('c-spell').value = r.body.spell.name;
    log(`Etched ${r.body.spell.rune} and bound ${r.body.endpoint}`, 201, `runestone ${r.body.runestone.bytes} bytes · commitment ${r.body.commitment}\nmanifest inscription ${r.body.inscription.bytes} bytes: ${JSON.stringify(r.body.inscription.manifest)}\nTo etch it on Bitcoin: node etch.js plan --rune ${r.body.spell.rune} --school ${r.body.spell.school} --to <your address>`);
    document.getElementById('rite').scrollIntoView({ behavior: 'smooth' });
  });
  $('copy-hex').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('hex').textContent.replace(/\s/g, '')); $('copy-hex').textContent = 'Copied'; } catch { $('copy-hex').textContent = 'Copy blocked'; }
    setTimeout(() => ($('copy-hex').textContent = 'Copy'), 1500);
  });
  $('b-call').addEventListener('click', call);
  $('b-pay').addEventListener('click', pay);
  $('b-retry').addEventListener('click', retry);
  $('b-mint').addEventListener('click', mint);
  $('b-hold').addEventListener('click', hold);
  try { $('h-addr').value = localStorage.getItem('sigil-holder') ?? ''; } catch {}
  $('h-addr').addEventListener('change', walletLine);
  $('h-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('h-msg').textContent); $('h-copy').textContent = 'Copied'; } catch { $('h-copy').textContent = 'Copy blocked'; } });
  $('h-unisat').addEventListener('click', async () => {
    try {
      const [addr] = await window.unisat.requestAccounts();
      if (addr) { $('h-addr').value = addr; await walletLine(); }
      $('h-sig').value = await window.unisat.signMessage($('h-msg').textContent, 'bip322-simple');
      hold();
    } catch (e) { log(`Wallet signing failed: ${e?.message ?? e}`, 'holder'); }
  });
  $('b-mine').addEventListener('click', mine);
  $('c-spell').addEventListener('change', () => { challenge = null; $('b-pay').disabled = $('b-retry').disabled = true; walletLine(); });
  $('grid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cast]');
    if (!b) return;
    $('c-spell').value = b.dataset.cast;
    $('c-spell').dispatchEvent(new Event('change'));
    document.getElementById('rite').scrollIntoView({ behavior: 'smooth' });
  });
  boot().catch((e) => { $('mode').textContent = 'failed to start'; console.error(e); });
}
