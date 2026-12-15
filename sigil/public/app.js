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
let fresh = null;       // name of the spell just etched, highlighted once
let lastTip = null, blockAt = Date.now();
const GLYPHS = [...'ᚠᚢᚦᚨᚱᚲᚷᚹᛃᛇᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ'];
const fmt = (n) => Number(n).toLocaleString('en-US');
// Where etchers get the command-line etcher (the branch holding Sigil).
const SOURCE = 'git clone -b claude/zealous-goldberg-wcrnz9 https://github.com/tObZ0/Radar && cd Radar/sigil && npm install';
const EXPLORER = { mainnet: 'https://mempool.space', testnet4: 'https://mempool.space/testnet4', signet: 'https://mempool.space/signet' };
const shq = (v) => `'${String(v).replace(/'/g, `'\\''`)}'`;
const chainMode = () => Boolean(state?.bindByTx);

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
    $('mode').textContent = st.bindByTx
      ? (st.lightning.billing ? `${st.network} · ${st.lightning.backend}` : st.network)
      : st.lightning.simulated ? 'live altar · test sats' : `live · ${st.lightning.backend} · real sats`;
  } catch {
    local = new Altar({ rootKey: hex(randomBytes(32)) });
    await seed(local);
    await sampleTraffic();
    $('mode').textContent = 'browser simulation';
  }
  await refresh();
  preview();
  setInterval(async () => { if (local) await api('/api/mine', { method: 'POST' }); refresh(); }, local ? 90000 : 8000);
  if (local) {
    $('blockbar').hidden = false;
    setInterval(() => ($('blockfill').style.width = `${Math.min(100, ((Date.now() - blockAt) / 90000) * 100)}%`), 1000);
  }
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
  $('w-admin').hidden = !state.etchNeedsAdmin || chainMode();
  $('etch-btn').hidden = chainMode();
  $('chainflow').hidden = !chainMode();
  $('b-call').disabled = !state.spells.length;
  if (chainMode()) {
    $('honesty').textContent = `This altar runs on Bitcoin ${state.network}. Block height and fees are live from mempool.space. A spell exists here only if its reveal transaction is confirmed on chain; its price, school and incantation are read from that transaction. ${state.lightning.billing ? `Paid calls are billed in real sats through ${state.lightning.backend}.` : 'Paid calls open soon; until then nothing is charged.'} ${state.holders ? 'Holder balances come from an ord indexer.' : 'Free holder casts need an ord indexer, which this altar does not have yet.'} ${state.oracle ? '' : 'Oracle spells are paused until a model is connected.'}`;
  }
  if (lastTip !== null && state.tip !== lastTip) { blockAt = Date.now(); $('dot').classList.remove('new'); void $('dot').offsetWidth; $('dot').classList.add('new'); }
  lastTip = state.tip;
  $('tip').textContent = fmt(state.tip);
  const sum = (f) => state.spells.reduce((a, s) => a + f(s), 0);
  $('st-spells').textContent = fmt(state.spells.length);
  $('st-calls').textContent = fmt(sum((s) => Number(s.calls)));
  $('st-sats').textContent = fmt(sum((s) => s.revenue.etcher + s.revenue.hoard + s.revenue.altar));
  $('fee').textContent = state.feeRate;
  $('minlen').textContent = `${state.minimumNameLength}+ letters at block ${fmt(state.tip)}`;
  $('split').textContent = `${state.split.etcher}% etcher, ${state.split.hoard}% holders, ${state.split.altar}% altar`;
  const sel = $('c-spell'), cur = sel.value;
  sel.innerHTML = state.spells.length ? state.spells.map((s) => `<option value="${esc(s.name)}">${esc(s.symbol)} ${esc(s.rune)} (${esc(s.price)} sats)</option>`).join('') : '<option value="">No spells bound yet</option>';
  if (cur && state.spells.some((s) => s.name === cur)) sel.value = cur;
  const net = esc(state.network ?? 'this altar');
  $('grid').innerHTML = state.spells.length ? state.spells.map(card).join('')
    : `<p class="example-note"><span class="xtag">Examples</span> Nothing is bound on ${net} yet. These are templates showing what a spell looks like; pick one to fill the etch form, or write your own.</p>` + EXAMPLES.map(exampleCard).join('');
  const busy = [...state.spells].sort((a, b) => Number(b.calls) - Number(a.calls)).slice(0, 6);
  if (state.echoes.length) {
    $('echoes').innerHTML = state.echoes.slice(0, 12).map((e) => `<li><span class="g">${esc(e.symbol)}</span><span>${esc(e.rune)}</span><span class="v">${e.via === 'l402' ? `<span class="paid">${esc(e.sats)} sats</span>` : 'holder mana'} · ${ago(e.at)}</span></li>`).join('');
  } else {
    const ex = [[1, 'l402'], [0, 'l402'], [2, 'mana'], [3, 'l402'], [1, 'mana'], [2, 'l402']].map(([i, via]) => [EXAMPLES[i], via]);
    $('echoes').innerHTML = `<li class="ex-head"><span class="xtag">Example</span> how casts appear here</li>`
      + ex.map(([x, via]) => `<li class="ex"><span class="g">${esc(x.symbol)}</span><span>${esc(x.rune)}</span><span class="v">${via === 'l402' ? `<span class="paid">${esc(x.price)} sats</span> · L402` : 'holder mana · free'}</span></li>`).join('');
  }
  if (busy.length) {
    const top = Math.max(1, ...busy.map((s) => Number(s.calls)));
    $('leyline').innerHTML = busy.map((s) => `<li><div class="lbl"><span>${esc(s.symbol)} ${esc(s.rune)}</span><span>${fmt(s.calls)}</span></div><div class="bar"><i style="width:${(Number(s.calls) / top) * 100}%"></i></div></li>`).join('');
  } else {
    const shape = [100, 72, 48, 30];
    $('leyline').innerHTML = `<li class="ex-head"><span class="xtag">Example</span> spells ranked by paid calls</li>`
      + EXAMPLES.map((x, i) => `<li class="ex"><div class="lbl"><span>${esc(x.symbol)} ${esc(x.rune)}</span><span>${x.school}</span></div><div class="bar"><i style="width:${shape[i]}%"></i></div></li>`).join('');
  }
  walletLine();
  preview();
}

function ago(t) {
  if (!t) return '';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
}

// Templates shown while no spell is bound. Clearly marked as examples, never as live data.
const EXAMPLES = [
  { rune: 'FEE•WHISPERER', symbol: '≋', school: 'scry', feed: 'fees', price: 3, tide: true, amount: '500', cap: '21000', mana: '500', what: 'Live fee rate and a one-line read of the mempool mood. Tidal price: costs more when the chain is busy.' },
  { rune: 'MEMPOOL•ORACLE', symbol: 'ᛟ', school: 'oracle', price: 21, amount: '1000', cap: '21000', mana: '2000', prompt: 'You are an oracle that lives in the Bitcoin mempool. Answer in two sentences, plainly, then give one cryptic line.', what: 'Ask anything; an AI answers in two plain sentences and one cryptic line.' },
  { rune: 'BLOCK•OMENS', symbol: 'ᚱ', school: 'omen', price: 1, amount: '100', cap: '21000', mana: '100', what: 'Block-seeded lots and a d20 roll. Provably tied to the latest block hash.' },
  { rune: 'THE•LEYLINE', symbol: 'ᛝ', school: 'scry', feed: 'leyline', price: 2, amount: '250', cap: '21000', mana: '250', what: 'Which spells on this altar are drawing the most calls right now.' },
];

function exampleCard(x, i) {
  return `<article class="spell example">
    <div class="top2"><div class="glyph" aria-hidden="true">${esc(x.symbol)}</div><div><h3>${esc(x.rune)}</h3><span class="chip">${esc(x.school)}</span> <span class="chip xchip">example</span></div></div>
    <p class="what">${esc(x.what)}</p>
    <div class="cost">${esc(x.price)} <small>sats per call${x.tide ? ', tidal' : ''}</small></div>
    <div class="nums"><div><b>${fmt(x.amount)}</b><span>per mint</span></div><div><b>${fmt(x.cap)}</b><span>mints</span></div><div><b>${fmt(x.mana)}</b><span>hold = free</span></div></div>
    <button type="button" class="ghost" data-template="${i}">Use this template</button>
  </article>`;
}

function useTemplate(x) {
  $('f-rune').value = x.rune; $('f-symbol').value = x.symbol;
  document.querySelector(`input[name=school][value=${x.school}]`).checked = true;
  if (x.prompt) $('f-prompt').value = x.prompt;
  if (x.feed) $('f-feed').value = x.feed;
  $('f-price').value = x.price; $('f-tide').checked = Boolean(x.tide);
  $('f-amount').value = x.amount; $('f-cap').value = x.cap; $('f-mana').value = x.mana;
  preview();
  $('etch').scrollIntoView({ behavior: 'smooth' });
  toast(`${x.rune} loaded. The name may already be taken on chain; change it before you etch.`);
}

function card(s) {
  const r = s.revenue, total = r.etcher + r.hoard + r.altar || 1;
  const what = s.school === 'oracle' ? s.prompt : s.school === 'scry' ? `Feed: ${s.feed}` : 'Block-seeded lots and a d20';
  const earned = r.etcher + r.hoard + r.altar;
  return `<article class="spell${s.name === fresh ? ' fresh' : ''}">
    <div class="top2"><div class="glyph" aria-hidden="true">${esc(s.symbol)}</div><div><h3>${esc(s.rune)}</h3><span class="chip">${esc(s.school)}</span></div></div>
    <p class="what">${esc(what.length > 110 ? what.slice(0, 110) + '…' : what)}</p>
    <div class="cost">${esc(s.price)} <small>sats per call${s.tide ? ', tidal' : ''}</small></div>
    <div class="nums"><div><b>${fmt(s.calls)}</b><span>calls</span></div><div><b>${fmt(earned)}</b><span>sats earned</span></div><div><b>${fmt(s.holders)}</b><span>holders</span></div></div>
    <div class="split" title="Revenue split: etcher, holders, altar"><i style="width:${(r.etcher / total) * 100}%"></i><i style="width:${(r.hoard / total) * 100}%"></i><i style="width:${(r.altar / total) * 100}%"></i></div>
    ${s.txid ? `<a class="onchain" href="${EXPLORER[state.network] ?? EXPLORER.mainnet}/tx/${esc(s.txid)}" target="_blank" rel="noopener">rune ${esc(s.id)} · view reveal ↗</a>` : ''}
    <button type="button" class="ghost" data-cast="${esc(s.name)}">Cast ${esc(s.symbol)}</button>
  </article>`;
}

// ---------- the stone ----------
const FUTHARK = [...'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ'];
function drawStone(name, spacers, symbol, hexStr) {
  const label = [...name].map((c, i) => c + (spacers & (1 << i) && i < name.length - 1 ? '•' : '')).join('');
  const fs = Math.max(18, Math.min(44, 400 / (label.length * 0.66)));
  let band = '';
  while (band.length < 175) band += hexStr + ' · ';
  band = band.slice(0, 168);
  const cx = 230, cy = 230;
  const ring = (r) => `M${cx},${cy - r} a${r},${r} 0 1,1 -0.01,0`;
  const ticks = Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * Math.PI * 2, r1 = 212, r2 = i % 6 ? 217 : 224;
    return `M${(cx + r1 * Math.sin(a)).toFixed(1)},${(cy - r1 * Math.cos(a)).toFixed(1)} L${(cx + r2 * Math.sin(a)).toFixed(1)},${(cy - r2 * Math.cos(a)).toFixed(1)}`;
  }).join(' ');
  const runes = FUTHARK.map((g, i) => {
    const deg = (i / FUTHARK.length) * 360;
    return `<text x="${cx}" y="${cy - 122}" transform="rotate(${deg} ${cx} ${cy})" text-anchor="middle" font-size="15" fill="#3a3a38" fill-opacity=".75">${g}</text>`;
  }).join('');
  $('stone').innerHTML = `
    <defs>
      <linearGradient id="metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbfbfa"/><stop offset=".28" stop-color="#cfcfcb"/><stop offset=".5" stop-color="#8d8d89"/><stop offset=".68" stop-color="#ecece9"/><stop offset="1" stop-color="#7b7b77"/></linearGradient>
      <linearGradient id="metal2" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f4f2"/><stop offset=".45" stop-color="#b9b9b5"/><stop offset=".7" stop-color="#e2e2df"/><stop offset="1" stop-color="#9c9c98"/></linearGradient>
      <radialGradient id="face" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#e3e3e0"/><stop offset="1" stop-color="#b4b4b0"/></radialGradient>
      <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><path d="M0,0 V5" stroke="#000" stroke-width=".6" stroke-opacity=".07"/></pattern>
      <filter id="blur" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="10"/></filter>
    </defs>
    <rect width="460" height="560" fill="#fff"/>
    <g stroke="#e4e4e1" fill="none"><path d="M0,${cy} H460 M${cx},0 V460"/><circle cx="${cx}" cy="${cy}" r="226" stroke-dasharray="3 5"/></g>
    <path d="${ticks}" stroke="#bdbdb9" stroke-width="1"/>
    <text x="18" y="26" font-family="JetBrains Mono, monospace" font-size="10.5" fill="#9a9a96" letter-spacing="1">OP_RETURN · OP_13</text>
    <text x="442" y="26" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="10.5" fill="#9a9a96" letter-spacing="1">${hexStr.length / 2} BYTES</text>
    <ellipse cx="${cx + 10}" cy="${cy + 200}" rx="150" ry="16" fill="#000" opacity=".18" filter="url(#blur)"/>
    <circle cx="${cx}" cy="${cy}" r="192" fill="url(#metal)"/>
    <circle cx="${cx}" cy="${cy}" r="178" fill="url(#metal2)"/>
    <circle cx="${cx}" cy="${cy}" r="178" fill="url(#hatch)"/>
    <path id="band" d="${ring(163)}" fill="none"/>
    <text font-family="JetBrains Mono, monospace" font-size="10.5" fill="#2b2b29" letter-spacing=".4" dy="3.5"><textPath href="#band">${esc(band)}</textPath></text>
    <circle cx="${cx}" cy="${cy}" r="149" fill="url(#face)" stroke="#8d8d89" stroke-width="1.2"/>
    <circle cx="${cx}" cy="${cy}" r="149" fill="url(#hatch)"/>
    <circle cx="${cx}" cy="${cy}" r="141" fill="none" stroke="#fff" stroke-width="1.2"/>
    <g font-family="Inter, sans-serif">${runes}</g>
    <circle cx="${cx}" cy="${cy}" r="104" fill="none" stroke="#a5a5a1" stroke-width="1"/>
    <circle cx="${cx}" cy="${cy}" r="102" fill="none" stroke="#fff" stroke-width="1"/>
    <text x="${cx + 1.5}" y="${cy + 36.5}" text-anchor="middle" font-family="Inter, sans-serif" font-size="104" font-weight="500" fill="#fff">${esc(symbol)}</text>
    <text x="${cx}" y="${cy + 35}" text-anchor="middle" font-family="Inter, sans-serif" font-size="104" font-weight="500" fill="#1c1c1b">${esc(symbol)}</text>
    <text x="${cx}" y="502" text-anchor="middle" font-family="Inter Tight, Inter, sans-serif" font-size="${fs.toFixed(1)}" font-weight="600" letter-spacing="-1" fill="#0b0b0b">${esc(label)}</text>
    <text x="${cx}" y="530" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10.5" fill="#8a8a86" letter-spacing="1.5">${name.length} LETTERS · TURBO · OPEN MINT</text>`;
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

const words = (sp) => { const n = sp.toString(2).split('1').length - 1; return n ? `, ${n} spacer${n > 1 ? 's' : ''}` : ''; };
const spaced = (name, sp) => [...name].map((c, i) => c + (sp & (1 << i) ? '•' : '')).join('');

function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3800);
}

function step(n) {
  [...$('steps').children].forEach((li, i) => li.classList.toggle('done', i < n));
}

function form() {
  return {
    rune: $('f-rune').value, symbol: $('f-symbol').value, school: document.querySelector('input[name=school]:checked').value, prompt: $('f-prompt').value,
    feed: $('f-feed').value, price: Number($('f-price').value), amount: $('f-amount').value.trim(), cap: $('f-cap').value.trim(),
    manaPer: $('f-mana').value.trim(), tide: $('f-tide').checked, etcher: WALLET,
  };
}

function preview() {
  const f = form();
  $('w-prompt').hidden = f.school !== 'oracle';
  $('w-feed').hidden = f.school !== 'scry';
  const sym = [...(f.symbol || '¤')][0];
  for (const b of $('glyphs').children) b.setAttribute('aria-pressed', String(b.textContent === sym));
  const fee = state?.feeRate ?? 1;
  const now = f.tide ? Math.ceil(f.price * Math.max(1, fee / 10)) : f.price;
  $('pricehint').textContent = f.price > 0 ? (f.tide ? `About ${fmt(now)} sats per call right now, at ${fee} sat/vB. Never below ${fmt(f.price)}.` : `Always ${fmt(f.price)} sats per call.`) : '';
  if (chainMode()) {
    const to = $('f-to').value.trim() || '<your bc1p address>';
    const flags = [`--network ${state.network}`, `--rune ${shq(f.rune.toUpperCase())}`, `--symbol ${shq(sym)}`, `--school ${f.school}`,
      ...(f.school === 'oracle' ? [`--prompt ${shq(f.prompt)}`] : []), ...(f.school === 'scry' ? [`--feed ${f.feed}`] : []),
      `--price ${f.price}`, ...(f.tide ? ['--tide'] : []), `--amount ${f.amount || 1000}`, `--cap ${f.cap || 21000}`, `--mana ${f.manaPer || f.amount || 1000}`, `--to ${to}`];
    $('cmd-setup').textContent = SOURCE;
    $('cmd-plan').textContent = `node etch.js plan ${flags.join(' ')}`;
    $('cmd-reveal').textContent = `node etch.js reveal --rune ${shq(f.rune.toUpperCase())} --broadcast --altar ${location.origin}`;
  }
  $('supplysum').textContent = `${fmt(f.amount || 0)} per mint · cap ${fmt(f.cap || 0)} mints`;
  try {
    const { name, spacers } = parseSpaced(f.rune);
    const tip = state?.tip ?? 0;
    $('namecount').textContent = `${name.length} letters${words(spacers)}.`;
    const payload = encipher({ name, spacers, symbol: sym, turbo: true, terms: { amount: BigInt(f.amount || 0), cap: BigInt(f.cap || 0), offset: [0n, 52560n] } });
    const script = runestoneScript(payload);
    drawStone(name, spacers, sym, toHex(script));
    $('hex').innerHTML = prettyHex(script);
    $('bytecount').textContent = `${script.length} bytes on chain`;
    $('stonecap').textContent = `${spaced(name, spacers)} · engraved live`;
    $('decoded').textContent = `Rune value ${name.length < minimumLength(tip) ? '(too short to etch yet) ' : ''}encodes ${name}; spacers bitmask ${spacers}; mint ${f.amount} per mint, cap ${f.cap}, open for 52,560 blocks.`;
    $('etch-err').textContent = name.length < minimumLength(tip) ? `At block ${tip} a name needs ${minimumLength(tip)} or more letters.` : '';
  } catch (e) {
    $('etch-err').textContent = e.message;
  }
}

// ---------- the rite ----------
function log(title, status, detail, answer) {
  const li = document.createElement('li');
  li.className = status === 402 ? 's402' : status === 200 || status === 201 ? 'ok' : '';
  li.innerHTML = `<div class="h"><span class="st">${esc(status)}</span><span>${esc(title)}</span></div>${answer ? `<p class="answer">${esc(answer)}</p>` : ''}${detail ? `<pre>${esc(detail)}</pre>` : ''}`;
  $('log').prepend(li);
  $('logempty').hidden = true;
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
  step(1);
  const q = encodeURIComponent($('c-input').value);
  const r = await api(`/s/${spell()}?q=${q}`);
  if (r.status === 402) {
    challenge = { ...r.body.pay, name: spell(), q, sats: r.body.price.sats };
    log(`GET /s/${spell()}: payment required, ${r.body.price.sats} sats`, 402,
      `WWW-Authenticate: L402 macaroon="${short(r.body.pay.macaroon)}", invoice="${r.body.pay.invoice}"\nOr ${r.body.hold.rule}`);
    $('b-pay').disabled = false; $('b-retry').disabled = true;
    step(2);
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
  $('logempty').hidden = true;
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
      step(3);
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
  step(3);
  log(`Wallet paid ${r.body.sats} sats over Lightning`, 'paid', `preimage ${r.body.preimage}\nsha256(preimage) is the payment hash inside the macaroon`);
  $('b-pay').disabled = true; $('b-retry').disabled = false;
}

async function retry() {
  if (!challenge?.preimage) return;
  const r = await api(`/s/${challenge.name}?q=${challenge.q}`, { headers: { authorization: `L402 ${challenge.macaroon}:${challenge.preimage}` } });
  log(`GET /s/${challenge.name} with Authorization: L402 …`, r.status, r.status === 200 ? `via ${r.body.via}, ${r.body.callsLeft} calls left on this token` : JSON.stringify(r.body), r.status === 200 ? answerOf(r.body.result) : '');
  $('b-retry').disabled = true;
  if (r.status === 200) step(4);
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
  blockAt = Date.now();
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
    const { left, perBlock } = r.body.mana;
    $('pips').innerHTML = perBlock === 0 ? '<small>none yet</small>' : perBlock > 12 ? `<small>${fmt(left)} of ${fmt(perBlock)}</small>` : Array.from({ length: perBlock }, (_, i) => `<i class="${i < left ? 'on' : ''}"></i>`).join('');
    $('wallet').textContent = `${short(address, 24)} holds ${fmt(r.body.balance)} of this rune${state.holders === 'ord' ? ' (read from ord)' : ''}. ${perBlock === 0 ? (state.holders === 'sim' ? 'Mint some to earn free casts.' : 'Hold more to earn free casts.') : `${left} of ${perBlock} free casts left in block ${fmt(r.body.mana.block)}.`}`;
  } else $('wallet').textContent = r.body?.detail ?? (r.body?.error === 'bad_address' ? 'That does not look like a Bitcoin address.' : 'Balance unavailable.');
}

{
  $('glyphs').innerHTML = GLYPHS.map((g) => `<button type="button" aria-pressed="false" aria-label="Glyph ${g}">${g}</button>`).join('');
  $('glyphs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { $('f-symbol').value = b.textContent; preview(); } });
  for (const id of ['f-rune', 'f-symbol', 'f-amount', 'f-cap', 'f-price', 'f-tide', 'f-mana']) $(id).addEventListener('input', preview);
  for (const r of document.querySelectorAll('input[name=school]')) r.addEventListener('change', preview);
  for (const t of [$('t-pay'), $('t-hold')]) t.addEventListener('click', () => {
    for (const o of [$('t-pay'), $('t-hold')]) { o.setAttribute('aria-selected', String(o === t)); $(o.getAttribute('aria-controls')).hidden = o !== t; }
  });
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
    fresh = r.body.spell.name;
    $('grid').innerHTML = state.spells.map(card).join('');
    toast(`${r.body.spell.rune} etched. Its endpoint is live at ${r.body.endpoint}`);
    log(`Etched ${r.body.spell.rune} and bound ${r.body.endpoint}`, 201, `runestone ${r.body.runestone.bytes} bytes · commitment ${r.body.commitment}\nmanifest inscription ${r.body.inscription.bytes} bytes: ${JSON.stringify(r.body.inscription.manifest)}\nTo etch it on Bitcoin: node etch.js plan --rune ${r.body.spell.rune} --school ${r.body.spell.school} --to <your address>`);
    document.getElementById('rite').scrollIntoView({ behavior: 'smooth' });
  });
  $('f-to').addEventListener('input', preview);
  $('f-prompt').addEventListener('input', preview);
  $('f-feed').addEventListener('change', preview);
  $('etch').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copy]');
    if (!b) return;
    try { await navigator.clipboard.writeText($(b.dataset.copy).textContent); b.textContent = 'Copied'; } catch { b.textContent = 'Copy blocked'; }
    setTimeout(() => (b.textContent = 'Copy'), 1500);
  });
  $('bind-btn').addEventListener('click', async () => {
    const txid = $('bind-txid').value.trim().toLowerCase();
    $('bind-err').textContent = '';
    if (!/^[0-9a-f]{64}$/.test(txid)) { $('bind-err').textContent = 'A txid is 64 hex characters.'; return; }
    $('bind-btn').disabled = true;
    const r = await api('/api/bind', post({ txid }));
    $('bind-btn').disabled = false;
    if (r.status !== 201) { $('bind-err').textContent = r.body?.detail ?? `Binding failed (${r.status})`; return; }
    fresh = r.body.spell.name;
    await refresh();
    $('c-spell').value = r.body.spell.name;
    toast(`${r.body.spell.rune} is bound. Its endpoint is live at ${r.body.endpoint}`);
    log(`Bound ${r.body.spell.rune} from reveal ${txid.slice(0, 12)}…`, 201, `rune id ${r.body.id ?? r.body.spell.id}\netcher ${r.body.etcher ?? r.body.spell.etcher}\nendpoint ${location.origin}${r.body.endpoint}`);
    document.getElementById('spells').scrollIntoView({ behavior: 'smooth' });
  });
  $('copy-hex').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('hex').textContent.replace(/\s/g, '')); $('copy-hex').textContent = 'Copied'; } catch { $('copy-hex').textContent = 'Copy blocked'; }
    setTimeout(() => ($('copy-hex').textContent = 'Copy hex'), 1500);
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
  $('c-spell').addEventListener('change', () => { challenge = null; step(0); $('b-pay').disabled = $('b-retry').disabled = true; walletLine(); });
  $('grid').addEventListener('click', (e) => {
    const t = e.target.closest('[data-template]');
    if (t) return useTemplate(EXAMPLES[Number(t.dataset.template)]);
    const b = e.target.closest('[data-cast]');
    if (!b) return;
    $('c-spell').value = b.dataset.cast;
    $('c-spell').dispatchEvent(new Event('change'));
    document.getElementById('rite').scrollIntoView({ behavior: 'smooth' });
  });
  boot().catch((e) => { $('mode').textContent = 'failed to start'; console.error(e); });
}
