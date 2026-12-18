/**
 * Transaction construction for treasury actions. Pure given its inputs (UTXOs, fee rate, key),
 * so simulations and tests produce exactly what execution would sign.
 */
import * as bitcoin from "bitcoinjs-lib";
import { encodeEdictRunestone } from "@scribe/core";
import { networkOf, type TreasuryKey } from "./wallet";

export type Utxo = { txid: string; vout: number; valueSats: number; confirmed: boolean };

/** UTXOs at or below this value are presumed to carry inscriptions or runes and are never used for fees. */
export const POSTAGE_GUARD_SATS = 10_000;
export const DUST_SATS = 546;

export type BuildRequest =
  | { kind: "transfer"; destination: string; amountSats: number; feeRate: number }
  | { kind: "rune_burn"; runeId: string; amount: bigint; runeUtxo: { txid: string; vout: number; valueSats: number }; feeRate: number };

export type BuiltTx = {
  hex: string | null; // null when not signed (simulation)
  txid: string | null;
  vsize: number;
  feeSats: number;
  inputs: { txid: string; vout: number; valueSats: number }[];
  outputs: { address: string | null; valueSats: number; script?: string }[];
  changeSats: number;
};

const vbytesP2tr = { overhead: 10.5, input: 57.5, output: 43 };
const vbytesP2wpkh = { overhead: 10.5, input: 68, output: 31 };

export function buildTransaction(key: TreasuryKey, utxos: Utxo[], req: BuildRequest, sign: boolean): BuiltTx {
  const net = networkOf(key.network);
  const vb = key.type === "p2tr" ? vbytesP2tr : vbytesP2wpkh;
  const psbt = new bitcoin.Psbt({ network: net });
  const inputs: BuiltTx["inputs"] = [];
  const outputs: BuiltTx["outputs"] = [];
  let fixedOutVbytes = 0;
  let target = 0;

  if (req.kind === "rune_burn") {
    // Input 0 is the rune-bearing UTXO. Output 0 is the runestone; the edict targets it, burning the amount.
    // Any unallocated runes go to the first non-OP_RETURN output (the change back to the treasury).
    inputs.push({ txid: req.runeUtxo.txid, vout: req.runeUtxo.vout, valueSats: req.runeUtxo.valueSats });
    const [b, t] = req.runeId.split(":").map((x) => BigInt(x)) as [bigint, bigint];
    const script = encodeEdictRunestone([{ id: { block: b, tx: t }, amount: req.amount, output: 0 }]);
    outputs.push({ address: null, valueSats: 0, script: Buffer.from(script).toString("hex") });
    fixedOutVbytes += 9 + script.length;
  } else {
    if (req.amountSats < DUST_SATS) throw new Error(`amount below dust (${DUST_SATS} sats)`);
    outputs.push({ address: req.destination, valueSats: req.amountSats });
    fixedOutVbytes += vb.output;
    target = req.amountSats;
  }

  // Fee coin selection: confirmed, non-postage UTXOs, largest first.
  const pool = utxos
    .filter((u) => u.confirmed && u.valueSats > POSTAGE_GUARD_SATS && !inputs.some((i) => i.txid === u.txid && i.vout === u.vout))
    .sort((a, b) => b.valueSats - a.valueSats);
  const vsizeFor = (nIn: number, withChange: boolean) => Math.ceil(vb.overhead + nIn * vb.input + fixedOutVbytes + (withChange ? vb.output : 0));
  let inSum = inputs.reduce((a, i) => a + i.valueSats, 0);
  for (const u of pool) {
    if (inSum >= target + Math.ceil(vsizeFor(inputs.length, true) * req.feeRate) + DUST_SATS) break;
    inputs.push({ txid: u.txid, vout: u.vout, valueSats: u.valueSats });
    inSum += u.valueSats;
  }
  const feeWithChange = Math.ceil(vsizeFor(inputs.length, true) * req.feeRate);
  let change = inSum - target - feeWithChange;
  let fee = feeWithChange;
  let vsize = vsizeFor(inputs.length, true);
  if (change < DUST_SATS) {
    // no change output: everything left goes to fee, but a rune burn must keep a change output for leftover runes
    if (req.kind === "rune_burn") throw new Error("insufficient funds for a rune burn with change");
    vsize = vsizeFor(inputs.length, false);
    fee = inSum - target;
    change = 0;
    if (fee < Math.ceil(vsize * req.feeRate)) throw new Error(`insufficient funds: have ${inSum} sats, need ${target + Math.ceil(vsize * req.feeRate)}`);
  }
  if (change > 0) outputs.push({ address: key.address, valueSats: change });

  for (const i of inputs) psbt.addInput({ hash: i.txid, index: i.vout, ...key.inputFields(BigInt(i.valueSats)) });
  for (const o of outputs) {
    if (o.script) psbt.addOutput({ script: Buffer.from(o.script, "hex"), value: 0n });
    else psbt.addOutput({ address: o.address!, value: BigInt(o.valueSats) });
  }
  if (!sign) return { hex: null, txid: null, vsize, feeSats: fee, inputs, outputs, changeSats: change };
  key.signAll(psbt);
  const tx = psbt.extractTransaction();
  return { hex: tx.toHex(), txid: tx.getId(), vsize: tx.virtualSize(), feeSats: fee, inputs, outputs, changeSats: change };
}
