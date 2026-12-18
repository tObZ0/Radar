/**
 * Pure analysis of one parsed block: everything here is derived from the block bytes alone.
 * No provider calls, no guessing. Values that need external state (input rune balances,
 * inscription numbers, holder counts) are left out and surfaced as unavailable by callers.
 */
import type { Block, Tx } from "../bitcoin/tx";
import { bytesToHex } from "../bitcoin/bytes";
import { decipher, isOpReturn, runeIdToString, type Artifact, type Etching } from "../runes/runestone";
import { applySpacers, isReserved, minimumNameLength, reservedRune, runeNameFromNumber } from "../runes/name";
import { detectTextProtocol, parseEnvelopes, tapscript } from "../ordinals/envelope";
import { parseScript } from "../bitcoin/script";

export type RuneEventKind = "ETCHING" | "MINT" | "TRANSFER" | "BURN" | "CENOTAPH";

export type RuneEvent = {
  kind: RuneEventKind;
  runeId: string | null; // "block:tx"
  txid: string;
  txIndex: number;
  seq: number; // order within the tx
  /** Declared amount in base units (edicts). `0` in an edict means "all remaining" per spec. */
  amount: string | null;
  vout: number | null;
  address: string | null;
  details: Record<string, unknown>;
};

export type EtchingRecord = {
  runeId: string;
  txid: string;
  txIndex: number;
  runeNumber: string;
  name: string;
  spacedName: string;
  reservedName: boolean;
  symbol: string | null;
  divisibility: number;
  spacers: number;
  premine: string;
  terms: { amount: string | null; cap: string | null; heightStart: string | null; heightEnd: string | null; offsetStart: string | null; offsetEnd: string | null } | null;
  turbo: boolean;
  cenotaph: boolean;
  /** Whether a tapscript input pushes the rune's commitment. Confirmation depth is checked separately. */
  commitmentInput: number | null;
  /** Name-length and reserved-name checks against the unlock schedule. */
  nameCheck: "ok" | "too_short" | "reserved_specified";
};

export type InscriptionRecord = {
  id: string;
  txid: string;
  txIndex: number;
  index: number;
  input: number;
  contentType: string | null;
  contentEncoding: string | null;
  contentLength: number;
  metaprotocol: string | null;
  protocol: string | null;
  protocolOp: string | null;
  protocolTick: string | null;
  parents: string[];
  delegate: string | null;
  pointer: string | null;
  /** First output when determinable from the reveal alone (input 0, no pointer, non-OP_RETURN output 0). */
  initialVout: number | null;
  initialAddress: string | null;
  preview: string | null;
  content: Uint8Array | null;
  flags: string[];
};

export type NotableTx = {
  txid: string;
  txIndex: number;
  kind: "LARGE_VALUE" | "CONSOLIDATION" | "FANOUT";
  totalOutSats: string;
  inputs: number;
  outputs: number;
  topOutputs: { vout: number; sats: string; address: string | null }[];
};

export type BlockIntel = {
  height: number;
  hash: string;
  prevHash: string;
  time: number;
  bits: number;
  txCount: number;
  size: number;
  weight: number;
  coinbaseTag: string | null;
  subsidyAndFeesSats: string;
  outputSats: string;
  runestones: number;
  cenotaphs: number;
  etchings: EtchingRecord[];
  runeEvents: RuneEvent[];
  inscriptions: InscriptionRecord[];
  notable: NotableTx[];
};

export type AnalysisOptions = {
  largeValueSats: bigint; // tx total output threshold
  consolidationInputs: number;
  fanoutOutputs: number;
  storeContentMaxBytes: number;
};

export const DEFAULT_ANALYSIS: AnalysisOptions = {
  largeValueSats: 500n * 100_000_000n,
  consolidationInputs: 500,
  fanoutOutputs: 1000,
  storeContentMaxBytes: 64 * 1024,
};

const utf8 = new TextDecoder("utf-8", { fatal: false });
const PREVIEWABLE = /^(text\/|application\/json)/;
const STORABLE = /^(image\/(png|jpeg|gif|webp|avif)|text\/plain|application\/json)/;

function commitmentBytes(rune: bigint): Uint8Array {
  const out: number[] = [];
  let v = rune;
  while (v > 0n) {
    out.push(Number(v & 0xffn));
    v >>= 8n;
  }
  return Uint8Array.from(out);
}

function findCommitment(tx: Tx, rune: bigint): number | null {
  const want = bytesToHex(commitmentBytes(rune));
  for (let i = 0; i < tx.inputs.length; i++) {
    const ts = tapscript(tx.inputs[i]!.witness);
    if (!ts) continue;
    const ins = parseScript(ts);
    if (!ins) continue;
    if (ins.some((x) => x.data && x.data.length > 0 && bytesToHex(x.data) === want)) return i;
  }
  return null;
}

function etchingRecord(tx: Tx, txIndex: number, height: number, etching: Etching | null, cenotaphRune: bigint | null, cenotaph: boolean): EtchingRecord {
  const specified = etching ? etching.rune : cenotaphRune;
  const runeNum = specified ?? reservedRune(BigInt(height), BigInt(txIndex));
  const name = runeNameFromNumber(runeNum);
  const spacers = etching?.spacers ?? 0;
  let nameCheck: EtchingRecord["nameCheck"] = "ok";
  if (specified !== null && isReserved(specified)) nameCheck = "reserved_specified";
  else if (specified !== null && name.length < minimumNameLength(height)) nameCheck = "too_short";
  const t = etching?.terms ?? null;
  const s = (v: bigint | null) => (v === null ? null : v.toString());
  return {
    runeId: `${height}:${txIndex}`,
    txid: tx.txid,
    txIndex,
    runeNumber: runeNum.toString(),
    name,
    spacedName: applySpacers(name, spacers),
    reservedName: specified === null,
    symbol: etching?.symbol ?? null,
    divisibility: etching?.divisibility ?? 0,
    spacers,
    premine: (etching?.premine ?? 0n).toString(),
    terms: t ? { amount: s(t.amount), cap: s(t.cap), heightStart: s(t.heightStart), heightEnd: s(t.heightEnd), offsetStart: s(t.offsetStart), offsetEnd: s(t.offsetEnd) } : null,
    turbo: etching?.turbo ?? false,
    cenotaph,
    commitmentInput: specified === null ? null : findCommitment(tx, runeNum),
    nameCheck,
  };
}

function runeEventsFor(tx: Tx, txIndex: number, height: number, art: Artifact): { events: RuneEvent[]; etching: EtchingRecord | null } {
  const events: RuneEvent[] = [];
  let seq = 0;
  const thisId = `${height}:${txIndex}`;
  let etching: EtchingRecord | null = null;

  if (art.kind === "cenotaph") {
    if (art.etching !== null) etching = etchingRecord(tx, txIndex, height, null, art.etching, true);
    events.push({ kind: "CENOTAPH", runeId: null, txid: tx.txid, txIndex, seq: seq++, amount: null, vout: art.vout, address: null, details: { flaw: art.flaw, note: "All runes in this transaction's inputs are burned." } });
    if (etching) events.push({ kind: "ETCHING", runeId: thisId, txid: tx.txid, txIndex, seq: seq++, amount: null, vout: null, address: null, details: { cenotaph: true, note: "Etched by a cenotaph: the rune exists but cannot be minted and any premine is burned." } });
    if (art.mint) events.push({ kind: "MINT", runeId: runeIdToString(art.mint), txid: tx.txid, txIndex, seq: seq++, amount: null, vout: null, address: null, details: { cenotaph: true, note: "Mint counted against the cap; minted amount is burned." } });
    return { events, etching };
  }

  if (art.etching) {
    etching = etchingRecord(tx, txIndex, height, art.etching, null, false);
    events.push({ kind: "ETCHING", runeId: thisId, txid: tx.txid, txIndex, seq: seq++, amount: etching.premine, vout: art.pointer, address: null, details: { premine: etching.premine } });
  }
  if (art.mint) {
    const vout = art.pointer ?? firstNonOpReturn(tx);
    events.push({ kind: "MINT", runeId: runeIdToString(art.mint), txid: tx.txid, txIndex, seq: seq++, amount: null, vout, address: vout === null ? null : tx.outputs[vout]?.address ?? null, details: {} });
  }
  for (const e of art.edicts) {
    const id = e.id.block === 0n && e.id.tx === 0n ? thisId : runeIdToString(e.id);
    const split = e.output === tx.outputs.length;
    const burn = !split && isOpReturn(tx, e.output);
    events.push({
      kind: burn ? "BURN" : "TRANSFER",
      runeId: id,
      txid: tx.txid,
      txIndex,
      seq: seq++,
      amount: e.amount.toString(),
      vout: split ? null : e.output,
      address: split ? null : tx.outputs[e.output]?.address ?? null,
      details: { declaredAmount: e.amount.toString(), allRemaining: e.amount === 0n, split },
    });
  }
  return { events, etching };
}

/** Rune events for one transaction at its true position in a block (ids like `0:0` resolve to height:txIndex). */
export function runeEventsForTx(tx: Tx, txIndex: number, height: number): { events: RuneEvent[]; etching: EtchingRecord | null } | null {
  const art = decipher(tx);
  if (!art) return null;
  return runeEventsFor(tx, txIndex, height, art);
}

/** Decode the etching in a single transaction at a known position (used to backfill older runes). */
export function etchingFromTx(tx: Tx, txIndex: number, height: number): EtchingRecord | null {
  const art = decipher(tx);
  if (!art) return null;
  return runeEventsFor(tx, txIndex, height, art).etching;
}

function firstNonOpReturn(tx: Tx): number | null {
  const i = tx.outputs.findIndex((o) => o.script[0] !== 0x6a);
  return i < 0 ? null : i;
}

function coinbaseTag(tx: Tx | undefined): string | null {
  if (!tx) return null;
  const s = tx.inputs[0]?.scriptSig;
  if (!s) return null;
  const printable = utf8.decode(s).replace(/[^\x20-\x7e]/g, "").trim();
  return printable.length >= 3 ? printable.slice(0, 80) : null;
}

export function analyzeBlock(block: Block, height: number, opts: AnalysisOptions = DEFAULT_ANALYSIS): BlockIntel {
  let runestones = 0;
  let cenotaphs = 0;
  const etchings: EtchingRecord[] = [];
  const runeEvents: RuneEvent[] = [];
  const inscriptions: InscriptionRecord[] = [];
  const notable: NotableTx[] = [];
  let outputSats = 0n;

  block.txs.forEach((tx, txIndex) => {
    const out = tx.outputs.reduce((a, o) => a + o.value, 0n);
    outputSats += out;
    if (tx.isCoinbase) return;

    // Runes (active from block 840,000)
    if (height >= 840_000) {
      const art = decipher(tx);
      if (art) {
        if (art.kind === "cenotaph") cenotaphs++;
        else runestones++;
        const r = runeEventsFor(tx, txIndex, height, art);
        runeEvents.push(...r.events);
        if (r.etching) etchings.push(r.etching);
      }
    }

    // Inscriptions
    const envs = parseEnvelopes(tx);
    envs.forEach((env, index) => {
      const len = env.body?.length ?? 0;
      const proto = detectTextProtocol(env.contentType, env.body);
      const previewable = env.body && env.contentType && PREVIEWABLE.test(env.contentType) && !env.contentEncoding;
      const storable = env.body && env.contentType && STORABLE.test(env.contentType) && !env.contentEncoding && len <= opts.storeContentMaxBytes;
      let initialVout: number | null = null;
      if (env.input === 0 && env.offset === 0 && env.pointer === null && tx.outputs[0] && tx.outputs[0].script[0] !== 0x6a && tx.outputs[0].value > 0n) initialVout = 0;
      const flags: string[] = [];
      if (env.duplicateField) flags.push("duplicate_field");
      if (env.unrecognizedEvenField) flags.push("unrecognized_even_field");
      if (env.incompleteField) flags.push("incomplete_field");
      if (env.pushnum) flags.push("pushnum");
      if (env.stutter) flags.push("stutter");
      if (env.input > 0 || env.offset > 0) flags.push("not_first_envelope");
      inscriptions.push({
        id: env.id,
        txid: tx.txid,
        txIndex,
        index,
        input: env.input,
        contentType: env.contentType,
        contentEncoding: env.contentEncoding,
        contentLength: len,
        metaprotocol: env.metaprotocol,
        protocol: proto?.protocol ?? null,
        protocolOp: proto?.op ?? null,
        protocolTick: proto?.tick ?? null,
        parents: env.parents,
        delegate: env.delegate,
        pointer: env.pointer === null ? null : env.pointer.toString(),
        initialVout,
        initialAddress: initialVout === null ? null : tx.outputs[initialVout]!.address,
        preview: previewable ? utf8.decode(env.body!.subarray(0, 1024)) : null,
        content: storable ? env.body : null,
        flags,
      });
    });

    // Notable movements: facts only (sizes and counts); no attribution or intent.
    const kind: NotableTx["kind"] | null =
      out >= opts.largeValueSats ? "LARGE_VALUE" : tx.inputs.length >= opts.consolidationInputs ? "CONSOLIDATION" : tx.outputs.length >= opts.fanoutOutputs ? "FANOUT" : null;
    if (kind) {
      const top = tx.outputs
        .map((o, vout) => ({ vout, sats: o.value, address: o.address }))
        .sort((a, b) => (b.sats > a.sats ? 1 : b.sats < a.sats ? -1 : 0))
        .slice(0, 5)
        .map((o) => ({ ...o, sats: o.sats.toString() }));
      notable.push({ txid: tx.txid, txIndex, kind, totalOutSats: out.toString(), inputs: tx.inputs.length, outputs: tx.outputs.length, topOutputs: top });
    }
  });

  const cb = block.txs[0];
  return {
    height,
    hash: block.header.hash,
    prevHash: block.header.prevHash,
    time: block.header.time,
    bits: block.header.bits,
    txCount: block.txs.length,
    size: block.size,
    weight: block.weight,
    coinbaseTag: coinbaseTag(cb),
    subsidyAndFeesSats: (cb ? cb.outputs.reduce((a, o) => a + o.value, 0n) : 0n).toString(),
    outputSats: outputSats.toString(),
    runestones,
    cenotaphs,
    etchings,
    runeEvents,
    inscriptions,
    notable,
  };
}

/** Block subsidy in sats at a height (mainnet schedule). */
export function blockSubsidy(height: number): bigint {
  const halvings = Math.floor(height / 210_000);
  if (halvings >= 64) return 0n;
  return (50n * 100_000_000n) >> BigInt(halvings);
}
