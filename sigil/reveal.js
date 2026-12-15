// Commit/reveal transactions that etch a rune and inscribe its spell manifest
// in one reveal, following ord's rules:
//   - the reveal spends a taproot output by script path,
//   - that tapscript contains a data push equal to the rune's commitment,
//   - the commit has at least 6 confirmations when the reveal is mined,
//   - the runestone sits in an OP_RETURN output of the reveal.
// The tapscript is `<one-time key> OP_CHECKSIG <inscription envelope>`, the
// same shape ord itself uses. The one-time key never leaves your machine; it
// can also sweep the commit output back by key path (see recover).
import * as bitcoin from 'bitcoinjs-lib';
import * as ecc from '@bitcoinerlab/secp256k1';
import { ECPairFactory } from 'ecpair';
import { decipher, toHex, fromHex } from './public/lib/runes.js';

bitcoin.initEccLib(ecc);
export const ECPair = ECPairFactory(ecc);

export const NETWORKS = {
  mainnet: { net: bitcoin.networks.bitcoin, api: 'https://mempool.space/api' },
  testnet4: { net: bitcoin.networks.testnet, api: 'https://mempool.space/testnet4/api' },
  signet: { net: bitcoin.networks.testnet, api: 'https://mempool.space/signet/api' },
  regtest: { net: bitcoin.networks.regtest, api: null },
};
export const COMMIT_CONFIRMATIONS = 6;
const LEAF_VERSION = 0xc0;
const SCHNORR_SIG_BYTES = 64;

const xOnly = (pub) => pub.slice(1, 33);
const concat = (...parts) => Uint8Array.from(parts.flatMap((p) => [...p]));

export function leafScript(pubkey, envelope) {
  return concat([0x20], xOnly(pubkey), [0xac], envelope); // <x-only key> OP_CHECKSIG <envelope>
}

export function commitOutput(pubkey, leaf, network) {
  const p = bitcoin.payments.p2tr({
    internalPubkey: xOnly(pubkey), scriptTree: { output: leaf }, redeem: { output: leaf, redeemVersion: LEAF_VERSION }, network,
  });
  return { address: p.address, script: p.output, controlBlock: p.witness[p.witness.length - 1], merkleRoot: p.hash };
}

function revealPsbt({ keyPair, leaf, commit, utxo, destination, runestone, outValue, network }) {
  const psbt = new bitcoin.Psbt({ network });
  psbt.addInput({
    hash: utxo.txid, index: utxo.vout,
    witnessUtxo: { script: commit.script, value: BigInt(utxo.value) },
    tapLeafScript: [{ leafVersion: LEAF_VERSION, script: leaf, controlBlock: commit.controlBlock }],
  });
  // Destination first: the inscription lands on its first sat, and the
  // premine goes to the first non-OP_RETURN output by default.
  psbt.addOutput({ address: destination, value: BigInt(outValue) });
  psbt.addOutput({ script: runestone, value: 0n });
  psbt.signInput(0, keyPair);
  if (!psbt.validateSignaturesOfInput(0, (pub, msg, sig) => ecc.verifySchnorr(msg, pub, sig))) throw new Error('reveal signature failed to verify');
  psbt.finalizeAllInputs();
  return psbt.extractTransaction();
}

/** vsize of the reveal: deterministic because a Schnorr signature is always 64 bytes. */
export function revealVsize(args) {
  return revealPsbt({ ...args, utxo: { txid: '00'.repeat(32), vout: 0, value: 1_000_000 }, outValue: 100_000 }).virtualSize();
}

/** Plan: what to send to the commit address so the reveal pays `feeRate` and leaves `postage` at the destination. */
export function plan({ blueprint, destination, feeRate, postage = 10_000, network = 'mainnet', wif }) {
  const { net } = NETWORKS[network] ?? (() => { throw new Error(`unknown network ${network}`); })();
  bitcoin.address.toOutputScript(destination, net); // throws on a wrong-network or malformed address
  if (!(feeRate >= 1)) throw new Error('fee rate must be at least 1 sat/vB');
  if (!(postage >= 546)) throw new Error('postage must be at least 546 sats');
  const keyPair = wif ? ECPair.fromWIF(wif, net) : ECPair.makeRandom({ network: net });
  const leaf = leafScript(keyPair.publicKey, blueprint.envelope);
  const commit = commitOutput(keyPair.publicKey, leaf, net);
  const vsize = revealVsize({ keyPair, leaf, commit, destination, runestone: blueprint.script, network: net });
  const revealFee = Math.ceil(vsize * feeRate);
  return {
    network, destination, feeRate, postage, revealVsize: vsize, revealFee,
    commitAddress: commit.address, commitAmount: postage + revealFee,
    wif: keyPair.toWIF(), leaf: toHex(leaf), runestone: toHex(blueprint.script), commitment: toHex(blueprint.commitment),
  };
}

/** Build and sign the reveal from a saved plan and the confirmed commit UTXO. */
export function buildReveal(p, utxo, { feeRate = p.feeRate } = {}) {
  const { net } = NETWORKS[p.network];
  const keyPair = ECPair.fromWIF(p.wif, net);
  const leaf = fromHex(p.leaf);
  const commit = commitOutput(keyPair.publicKey, leaf, net);
  const runestone = fromHex(p.runestone);
  const args = { keyPair, leaf, commit, destination: p.destination, runestone, network: net };
  const fee = Math.ceil(revealVsize(args) * feeRate);
  const outValue = utxo.value - fee; // anything sent above the plan stays with you at the destination
  if (outValue < 546) throw new Error(`commit output holds ${utxo.value} sats; the reveal fee alone is ${fee} at ${feeRate} sat/vB`);
  const tx = revealPsbt({ ...args, utxo, outValue });
  return { tx, hex: tx.toHex(), txid: tx.getId(), fee, outValue, vsize: tx.virtualSize() };
}

/** Sweep the commit output to `to` by key path, if a reveal must be abandoned. */
export function buildRecovery(p, utxo, to, feeRate) {
  const { net } = NETWORKS[p.network];
  const keyPair = ECPair.fromWIF(p.wif, net);
  const commit = commitOutput(keyPair.publicKey, fromHex(p.leaf), net);
  const tweaked = keyPair.tweak(bitcoin.crypto.taggedHash('TapTweak', concat(xOnly(keyPair.publicKey), commit.merkleRoot)));
  const make = (out) => {
    const psbt = new bitcoin.Psbt({ network: net });
    psbt.addInput({ hash: utxo.txid, index: utxo.vout, witnessUtxo: { script: commit.script, value: BigInt(utxo.value) }, tapInternalKey: xOnly(keyPair.publicKey), tapMerkleRoot: commit.merkleRoot });
    psbt.addOutput({ address: to, value: BigInt(out) });
    psbt.signInput(0, tweaked);
    psbt.finalizeAllInputs();
    return psbt.extractTransaction();
  };
  const fee = Math.ceil(make(utxo.value - 1000).virtualSize() * feeRate);
  if (utxo.value - fee < 546) throw new Error('not enough left to recover after fees');
  const tx = make(utxo.value - fee);
  return { hex: tx.toHex(), txid: tx.getId(), fee };
}

// Data pushes in script order, read byte by byte as ord does (bitcoinjs's
// decompile would turn a 1-byte push such as [13] into the opcode OP_13).
export function rawPushes(script) {
  const out = [];
  for (let i = 0; i < script.length;) {
    const op = script[i++];
    let n = -1;
    if (op === 0x00) n = 0;
    else if (op <= 0x4b) n = op;
    else if (op === 0x4c) n = script[i++];
    else if (op === 0x4d) { n = script[i] | (script[i + 1] << 8); i += 2; }
    else if (op === 0x4e) { n = script[i] | (script[i + 1] << 8) | (script[i + 2] << 16) | (script[i + 3] << 24); i += 4; }
    if (n >= 0) { out.push(script.slice(i, i + n)); i += n; }
  }
  return out;
}

/**
 * Independent check of a signed reveal against ord's etching rules, reading
 * only the raw transaction: script-path witness, commitment push, runestone.
 */
export function checkReveal(hex, { commitment, name, prevoutScript }) {
  const tx = bitcoin.Transaction.fromHex(hex);
  const problems = [];
  const w = tx.ins[0]?.witness ?? [];
  // Script path spend: [signature, tapscript, control block] (annex not used).
  if (w.length !== 3) problems.push(`input 0 witness has ${w.length} items, expected 3`);
  if (w[0] && w[0].length !== SCHNORR_SIG_BYTES) problems.push('signature is not a 64-byte Schnorr signature');
  if (w[2] && ((w[2][0] & 0xfe) !== LEAF_VERSION || (w[2].length - 33) % 32 !== 0)) problems.push('bad control block');
  const pushes = w[1] ? rawPushes(w[1]) : [];
  if (!pushes.some((d) => toHex(d) === commitment)) problems.push('tapscript has no push equal to the rune commitment');
  if (prevoutScript && !(prevoutScript.length === 34 && prevoutScript[0] === 0x51 && prevoutScript[1] === 0x20)) problems.push('spent output is not taproot');
  const ret = tx.outs.find((o) => o.script[0] === 0x6a && o.script[1] === 0x5d);
  if (!ret) problems.push('no runestone output');
  else {
    const d = decipher(ret.script);
    if (d.etching?.name !== name) problems.push(`runestone etches ${d.etching?.name}, expected ${name}`);
  }
  if (tx.outs.filter((o) => o.script[0] === 0x6a).length > 1) problems.push('more than one OP_RETURN output');
  return { ok: problems.length === 0, problems, txid: tx.getId(), vsize: tx.virtualSize() };
}
