#!/usr/bin/env node
// Etch a rune and bind its spell in one Bitcoin transaction.
//
//   node etch.js plan    --rune WHISPERING•TIDES --school oracle --prompt "…" --to bc1p… [options]
//   node etch.js status  --rune WHISPERING•TIDES
//   node etch.js reveal  --rune WHISPERING•TIDES [--broadcast] [--altar URL --admin-token T]
//   node etch.js recover --rune WHISPERING•TIDES --to bc1p… [--broadcast]
//   node etch.js bind    --rune WHISPERING•TIDES --altar URL   (once the reveal confirms)
//
// plan makes a one-time key and a commit address, and saves both in
// data/etchings/<RUNE>.json. That file can spend the commit: keep it until the
// reveal confirms. You fund the commit from any wallet; reveal signs locally.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { blueprint } from './public/lib/altar.js';
import { parseSpaced, spaced, minimumLength, fromHex } from './public/lib/runes.js';
import { OrdIndexer } from './indexer.js';
import { NETWORKS, COMMIT_CONFIRMATIONS, plan, buildReveal, buildRecovery, checkReveal, commitOutput, ECPair } from './reveal.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const dir = join(process.env.SIGIL_DATA_DIR ?? join(here, 'data'), 'etchings');

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const key = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else { out[key] = next; i++; }
  }
  return out;
}

const die = (msg) => { console.error(`error: ${msg}`); process.exit(1); };
const say = (...l) => console.log(l.join('\n'));
const planPath = (rune) => join(dir, `${parseSpaced(rune).name}.json`);

function loadPlan(rune) {
  if (!rune) die('--rune is required');
  try { return JSON.parse(readFileSync(planPath(rune), 'utf8')); } catch { die(`no plan for ${rune}; run "node etch.js plan" first`); }
}

function api(o, network) {
  const url = o.api ?? NETWORKS[network]?.api;
  if (!url) die(`--api is required for ${network} (a mempool.space-compatible API)`);
  const get = async (path, as = 'json') => {
    const r = await fetch(`${url}${path}`);
    if (!r.ok) throw new Error(`${path}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
    return as === 'json' ? r.json() : r.text();
  };
  return {
    tip: async () => Number(await get('/blocks/tip/height', 'text')),
    fees: () => get('/v1/fees/recommended'),
    utxos: (address) => get(`/address/${address}/utxo`),
    broadcast: async (hex) => {
      const r = await fetch(`${url}/tx`, { method: 'POST', body: hex });
      const text = await r.text();
      if (!r.ok) throw new Error(`broadcast rejected: ${text.slice(0, 300)}`);
      return text.trim();
    },
  };
}

async function commitUtxo(p, net) {
  const [utxos, tip] = await Promise.all([net.utxos(p.commitAddress), net.tip()]);
  if (!utxos.length) return { tip, utxo: null };
  const pick = utxos.sort((a, b) => b.value - a.value)[0];
  const confs = pick.status?.confirmed ? tip - pick.status.block_height + 1 : 0;
  return { tip, utxo: { txid: pick.txid, vout: pick.vout, value: pick.value }, confs, others: utxos.length - 1 };
}

const SPELL_KEYS = ['rune', 'symbol', 'school', 'prompt', 'feed', 'price', 'amount', 'cap', 'premine', 'divisibility', 'manaPer', 'tide'];

async function cmdPlan(o) {
  const network = o.network ?? 'mainnet';
  if (!NETWORKS[network]) die(`--network must be one of ${Object.keys(NETWORKS).join(', ')}`);
  if (!o.rune || !o.to) die('plan needs --rune and --to (the address that receives the inscription and premine)');
  const net = api(o, network);
  const tip = o.height ? Number(o.height) : await net.tip();
  const input = Object.fromEntries(SPELL_KEYS.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
  if (o.mana) input.manaPer = o.mana;
  // The reveal confirms at least 6 blocks from now; check the name against that height.
  const b = blueprint(input, tip + COMMIT_CONFIRMATIONS);
  const ordUrl = o.ord ?? process.env.ORD_URL;
  if (ordUrl) {
    const taken = await new OrdIndexer({ url: ordUrl }).rune(b.fields.name);
    if (taken) die(`${spaced(b.fields.name, b.fields.spacers)} is already etched on chain (block ${taken.block}); pick another name`);
  }
  const feeRate = o.feeRate ? Number(o.feeRate) : (await net.fees()).halfHourFee;
  const p = plan({ blueprint: b, destination: o.to, feeRate, postage: o.postage ? Number(o.postage) : undefined, network });
  const saved = { v: 1, rune: spaced(b.fields.name, b.fields.spacers), spell: input, createdAt: new Date().toISOString(), plannedAtHeight: tip, ...p };
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    writeFileSync(planPath(o.rune), JSON.stringify(saved, null, 2) + '\n', { mode: 0o600, flag: o.force ? 'w' : 'wx' });
  } catch (e) {
    if (e.code === 'EEXIST') die(`a plan for ${saved.rune} already exists at ${planPath(o.rune)}. If its commit was never funded, rerun with --force.`);
    throw e;
  }
  say(
    `Planned ${saved.rune} ${b.fields.symbol} on ${network} (${b.fields.school} spell, ${b.fields.price} sats per call)`,
    '',
    `  Send exactly   ${p.commitAmount} sats`,
    `  to             ${p.commitAddress}`,
    '',
    `  Covers the reveal fee (${p.revealFee} sats = ${p.revealVsize} vB × ${feeRate} sat/vB) and ${p.postage} sats of postage`,
    `  that end up at ${o.to} with the inscription${b.fields.premine ? ' and the premine' : ''}.`,
    `  Runestone ${b.script.length} bytes · commitment ${p.commitment} · manifest ${b.envelope.length} byte envelope`,
    '',
    `Saved ${planPath(o.rune)} (contains the one-time key; keep it until the reveal confirms).`,
    `After ${COMMIT_CONFIRMATIONS} confirmations: node etch.js reveal --rune ${saved.rune} --broadcast`,
  );
}

async function cmdStatus(o) {
  const p = loadPlan(o.rune);
  const { tip, utxo, confs, others } = await commitUtxo(p, api(o, p.network));
  if (!utxo) return say(`${p.rune}: waiting for ${p.commitAmount} sats at ${p.commitAddress} (tip ${tip}).`);
  const left = Math.max(0, COMMIT_CONFIRMATIONS - confs);
  say(
    `${p.rune}: commit ${utxo.txid}:${utxo.vout} holds ${utxo.value} sats, ${confs} confirmation${confs === 1 ? '' : 's'}.`,
    left ? `Reveal in ${left} more block${left === 1 ? '' : 's'}.` : 'Ready: node etch.js reveal --rune ' + p.rune + ' --broadcast',
    utxo.value < p.commitAmount ? `Warning: ${p.commitAmount - utxo.value} sats short of the plan; the reveal will pay a lower fee rate or fail.` : '',
    others ? `Note: ${others} more output(s) at the commit address; recover them with "node etch.js recover".` : '',
  );
}

async function cmdReveal(o) {
  const p = loadPlan(o.rune);
  const net = api(o, p.network);
  const { tip, utxo, confs } = await commitUtxo(p, net);
  if (!utxo) die(`commit address ${p.commitAddress} is not funded yet`);
  if (confs < COMMIT_CONFIRMATIONS && !o.force) die(`commit has ${confs}/${COMMIT_CONFIRMATIONS} confirmations; ord ignores etchings revealed earlier. Wait, then retry.`);
  const { name } = parseSpaced(p.rune);
  if (name.length < minimumLength(tip + 1)) die(`${p.rune} is not unlocked at block ${tip + 1}`);
  // Planned rate by default: anything sent above the plan stays with you at the
  // destination. Only an underfunded commit drops the rate to what fits.
  let feeRate = o.feeRate ? Number(o.feeRate) : p.feeRate;
  if (!o.feeRate && utxo.value < p.commitAmount) {
    feeRate = Math.floor((utxo.value - p.postage) / p.revealVsize);
    if (feeRate < 1) die(`commit holds ${utxo.value} sats, too little for postage plus a 1 sat/vB reveal; fund it more, or recover it`);
    say(`Commit is ${p.commitAmount - utxo.value} sats short of the plan; revealing at ${feeRate} sat/vB instead of ${p.feeRate}.`);
  }
  const r = buildReveal(p, utxo, { feeRate });
  const check = checkReveal(r.hex, { commitment: p.commitment, name, prevoutScript: commitOutput(ECPair.fromWIF(p.wif, NETWORKS[p.network].net).publicKey, fromHex(p.leaf), NETWORKS[p.network].net).script });
  if (!check.ok) die(`reveal failed self-check: ${check.problems.join('; ')}`);
  say(`Reveal ${r.txid}: ${r.vsize} vB, fee ${r.fee} sats (${feeRate} sat/vB), ${r.outValue} sats to ${p.destination}. Self-check passed.`);
  if (!o.broadcast) return say('', r.hex, '', 'Not broadcast. Add --broadcast, or submit the hex above with any node or explorer.');
  const txid = await net.broadcast(r.hex);
  say(`Broadcast ${txid}. ${p.rune} is etched once it confirms.`);
  try { writeFileSync(planPath(p.rune), JSON.stringify({ ...p, revealTxid: txid }, null, 2) + '\n', { mode: 0o600 }); } catch {}
  if (o.altar) await bindOn(o, p, txid);
}

// Chain altars bind from the confirmed reveal (POST /api/bind); older,
// off-chain altars take the spell fields with an admin token (POST /api/etch).
async function bindOn(o, p, txid) {
  const post = (path, body, headers = {}) => fetch(new URL(path, o.altar), { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
    .then(async (r) => ({ status: r.status, ok: r.ok, body: await r.json().catch(() => ({})) }));
  const r = await post('/api/bind', { txid });
  if (r.ok) return say(`Bound on ${o.altar}: ${r.body.endpoint} (rune id ${r.body.id})`);
  if (r.status === 409 && /not confirmed/.test(r.body.detail ?? '')) {
    return say(`The altar binds it once the reveal confirms. Then run: node etch.js bind --rune ${p.rune} --altar ${o.altar}`);
  }
  if (r.status !== 404 && r.status !== 501) return say(`Altar refused the binding: ${r.body.detail ?? r.status}`);
  const e = await post('/api/etch', { ...p.spell, etcher: p.destination }, o.adminToken ? { authorization: `Bearer ${o.adminToken}` } : {});
  say(e.ok ? `Bound on ${o.altar}: ${e.body.endpoint}` : `Altar refused the binding: ${e.body.detail ?? e.status}`);
}

async function cmdBind(o) {
  const p = loadPlan(o.rune);
  if (!o.altar) die('bind needs --altar URL');
  const txid = o.txid ?? p.revealTxid;
  if (!txid) die('no reveal txid in the plan; pass --txid');
  await bindOn(o, p, txid);
}

async function cmdRecover(o) {
  const p = loadPlan(o.rune);
  if (!o.to) die('recover needs --to');
  const net = api(o, p.network);
  const { utxo } = await commitUtxo(p, net);
  if (!utxo) die('nothing to recover at the commit address');
  const feeRate = o.feeRate ? Number(o.feeRate) : (await net.fees()).halfHourFee;
  const r = buildRecovery(p, utxo, o.to, feeRate);
  say(`Recovery ${r.txid}: sends ${utxo.value - r.fee} sats to ${o.to} (fee ${r.fee}). This abandons the etching.`);
  if (!o.broadcast) return say('', r.hex, '', 'Not broadcast. Add --broadcast to send it.');
  say(`Broadcast ${await net.broadcast(r.hex)}.`);
}

const o = args(process.argv.slice(2));
const cmd = { plan: cmdPlan, status: cmdStatus, reveal: cmdReveal, recover: cmdRecover, bind: cmdBind }[o._[0]];
if (!cmd) {
  say('usage: node etch.js plan|status|reveal|bind|recover --rune NAME [options]  (see README: "Etch on Bitcoin")');
  process.exit(o._[0] ? 1 : 0);
}
cmd(o).catch((e) => die(e.message));
