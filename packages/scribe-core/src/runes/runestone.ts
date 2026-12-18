/**
 * Runestone decoding, following the Runes specification implemented by `ord`
 * (https://docs.ordinals.com/runes/specification.html).
 *
 * A runestone lives in the first output whose script is OP_RETURN OP_13 <pushes>.
 * Any protocol violation makes the runestone a cenotaph: input runes are burned,
 * an etching yields an unmintable rune, and a mint still counts but its amount is burned.
 */
import type { Tx } from "../bitcoin/tx";
import { OP_13, OP_RETURN, parseScript } from "../bitcoin/script";

export const U128_MAX = (1n << 128n) - 1n;
const MAX_DIVISIBILITY = 38n;
const MAX_SPACERS = 0b00000111_11111111_11111111_11111111n;

export enum Tag {
  Body = 0,
  Divisibility = 1,
  Flags = 2,
  Spacers = 3,
  Rune = 4,
  Symbol = 5,
  Premine = 6,
  Cap = 8,
  Amount = 10,
  HeightStart = 12,
  HeightEnd = 14,
  OffsetStart = 16,
  OffsetEnd = 18,
  Mint = 20,
  Pointer = 22,
  Cenotaph = 126,
  Nop = 127,
}

const FLAG_ETCHING = 0n;
const FLAG_TERMS = 1n;
const FLAG_TURBO = 2n;

export type Flaw =
  | "edict_output"
  | "edict_rune_id"
  | "invalid_script"
  | "opcode"
  | "supply_overflow"
  | "trailing_integers"
  | "truncated_field"
  | "unrecognized_even_tag"
  | "unrecognized_flag"
  | "varint";

export type RuneIdT = { block: bigint; tx: bigint };
export const runeIdToString = (id: RuneIdT) => `${id.block}:${id.tx}`;

export type Edict = { id: RuneIdT; amount: bigint; output: number };
export type Terms = {
  amount: bigint | null;
  cap: bigint | null;
  heightStart: bigint | null;
  heightEnd: bigint | null;
  offsetStart: bigint | null;
  offsetEnd: bigint | null;
};
export type Etching = {
  rune: bigint | null; // numeric rune name; null = reserved name assigned by the protocol
  divisibility: number | null;
  premine: bigint | null;
  spacers: number | null;
  symbol: string | null;
  terms: Terms | null;
  turbo: boolean;
};

export type Artifact =
  | { kind: "runestone"; edicts: Edict[]; etching: Etching | null; mint: RuneIdT | null; pointer: number | null; vout: number }
  | { kind: "cenotaph"; flaw: Flaw; etching: bigint | null; mint: RuneIdT | null; vout: number };

/** Decode a sequence of unsigned LEB128 u128 integers. Returns null on a malformed varint. */
export function decodeIntegers(payload: Uint8Array): bigint[] | null {
  const out: bigint[] = [];
  let i = 0;
  while (i < payload.length) {
    let n = 0n;
    let shift = 0n;
    let done = false;
    for (let k = 0; k < 19; k++) {
      if (i >= payload.length) return null; // truncated
      const byte = payload[i++]!;
      const value = BigInt(byte & 0x7f);
      if (k === 18 && (value & 0b0111_1100n) !== 0n) return null; // overflow
      n |= value << shift;
      shift += 7n;
      if ((byte & 0x80) === 0) {
        done = true;
        break;
      }
    }
    if (!done) return null; // overlong
    out.push(n);
  }
  return out;
}

export function encodeVarint(n: bigint): number[] {
  const out: number[] = [];
  let v = n;
  while (v >> 7n > 0n) {
    out.push(Number(v & 0x7fn) | 0x80);
    v >>= 7n;
  }
  out.push(Number(v));
  return out;
}

/** Returns the runestone payload output, or null if the tx has none. */
function payload(tx: Tx): { vout: number; data: Uint8Array } | { vout: number; flaw: Flaw } | null {
  for (let vout = 0; vout < tx.outputs.length; vout++) {
    const script = tx.outputs[vout]!.script;
    if (script.length < 2 || script[0] !== OP_RETURN || script[1] !== OP_13) continue;
    const ins = parseScript(script.subarray(2));
    if (!ins) return { vout, flaw: "invalid_script" };
    const chunks: Uint8Array[] = [];
    for (const i of ins) {
      if (!i.data) return { vout, flaw: "opcode" };
      chunks.push(i.data);
    }
    const len = chunks.reduce((a, c) => a + c.length, 0);
    const data = new Uint8Array(len);
    let off = 0;
    for (const c of chunks) {
      data.set(c, off);
      off += c.length;
    }
    return { vout, data };
  }
  return null;
}

export function decipher(tx: Tx): Artifact | null {
  const p = payload(tx);
  if (!p) return null;
  const vout = p.vout;
  if ("flaw" in p) return { kind: "cenotaph", flaw: p.flaw, etching: null, mint: null, vout };
  const integers = decodeIntegers(p.data);
  if (!integers) return { kind: "cenotaph", flaw: "varint", etching: null, mint: null, vout };

  const fields = new Map<bigint, bigint[]>();
  const edicts: Edict[] = [];
  let flaw: Flaw | null = null;

  let i = 0;
  while (i < integers.length) {
    const tag = integers[i]!;
    if (tag === BigInt(Tag.Body)) {
      let block = 0n;
      let txi = 0n;
      const rest = integers.slice(i + 1);
      for (let j = 0; j < rest.length; j += 4) {
        const chunk = rest.slice(j, j + 4);
        if (chunk.length < 4) {
          flaw ??= "trailing_integers";
          break;
        }
        const [bd, td, amount, output] = chunk as [bigint, bigint, bigint, bigint];
        // delta-decode the rune id
        let nb: bigint;
        let nt: bigint;
        if (bd === 0n) {
          nb = block;
          nt = txi + td;
        } else {
          nb = block + bd;
          nt = td;
        }
        if (nb > 0xffff_ffff_ffff_ffffn || nt > 0xffff_ffffn || (nb === 0n && nt > 0n)) {
          flaw ??= "edict_rune_id";
          break;
        }
        block = nb;
        txi = nt;
        if (output > BigInt(tx.outputs.length)) {
          flaw ??= "edict_output";
          break;
        }
        edicts.push({ id: { block, tx: txi }, amount, output: Number(output) });
      }
      break;
    }
    const value = integers[i + 1];
    if (value === undefined) {
      flaw ??= "truncated_field";
      break;
    }
    const arr = fields.get(tag) ?? [];
    arr.push(value);
    fields.set(tag, arr);
    i += 2;
  }

  /** ord's Tag::take — consume the first N values for a tag if all are present and valid. */
  function take<T>(tag: number, n: number, map: (v: bigint[]) => T | null): T | null {
    const arr = fields.get(BigInt(tag));
    if (!arr || arr.length < n) return null;
    const vals = arr.slice(0, n);
    const out = map(vals);
    if (out === null) return null;
    arr.splice(0, n);
    if (arr.length === 0) fields.delete(BigInt(tag));
    return out;
  }

  const mint = take(Tag.Mint, 2, ([b, t]) => (b! > 0xffff_ffff_ffff_ffffn || t! > 0xffff_ffffn || (b === 0n && t! > 0n) ? null : { block: b!, tx: t! }));
  const pointer = take(Tag.Pointer, 1, ([v]) => (v! < BigInt(tx.outputs.length) ? Number(v) : null));
  const divisibility = take(Tag.Divisibility, 1, ([v]) => (v! <= MAX_DIVISIBILITY ? Number(v) : null));
  const amount = take(Tag.Amount, 1, ([v]) => v!);
  const rune = take(Tag.Rune, 1, ([v]) => v!);
  const cap = take(Tag.Cap, 1, ([v]) => v!);
  const premine = take(Tag.Premine, 1, ([v]) => v!);
  const spacers = take(Tag.Spacers, 1, ([v]) => (v! <= MAX_SPACERS ? Number(v) : null));
  const symbol = take(Tag.Symbol, 1, ([v]) => (v! <= 0x10ffffn && !(v! >= 0xd800n && v! <= 0xdfffn) ? String.fromCodePoint(Number(v)) : null));
  const offset = [take(Tag.OffsetStart, 1, ([v]) => (v! <= 0xffff_ffff_ffff_ffffn ? v! : null)), take(Tag.OffsetEnd, 1, ([v]) => (v! <= 0xffff_ffff_ffff_ffffn ? v! : null))];
  const height = [take(Tag.HeightStart, 1, ([v]) => (v! <= 0xffff_ffff_ffff_ffffn ? v! : null)), take(Tag.HeightEnd, 1, ([v]) => (v! <= 0xffff_ffff_ffff_ffffn ? v! : null))];

  let flags = take(Tag.Flags, 1, ([v]) => v!) ?? 0n;
  const takeFlag = (bit: bigint) => {
    const mask = 1n << bit;
    const set = (flags & mask) !== 0n;
    flags &= ~mask;
    return set;
  };
  const isEtching = takeFlag(FLAG_ETCHING);
  const hasTerms = takeFlag(FLAG_TERMS);
  const turbo = takeFlag(FLAG_TURBO);

  let etching: Etching | null = null;
  if (isEtching) {
    etching = {
      rune,
      divisibility,
      premine,
      spacers,
      symbol,
      terms: hasTerms ? { amount, cap, heightStart: height[0]!, heightEnd: height[1]!, offsetStart: offset[0]!, offsetEnd: offset[1]! } : null,
      turbo,
    };
    // supply = premine + cap * amount must fit in a u128
    const supply = (premine ?? 0n) + (etching.terms ? (etching.terms.cap ?? 0n) * (etching.terms.amount ?? 0n) : 0n);
    if (supply > U128_MAX) flaw ??= "supply_overflow";
  }

  if (flags !== 0n) flaw ??= "unrecognized_flag";
  for (const tag of fields.keys()) if (tag % 2n === 0n) flaw ??= "unrecognized_even_tag";

  if (flaw) return { kind: "cenotaph", flaw, etching: etching ? (etching.rune ?? null) : null, mint, vout };
  return { kind: "runestone", edicts, etching, mint, pointer, vout };
}

/** True when an output is an OP_RETURN (runes sent there are burned). */
export const isOpReturn = (tx: Tx, vout: number) => tx.outputs[vout]?.script[0] === OP_RETURN;

/**
 * Encode a runestone script carrying only edicts (used by the treasury signer for burns).
 * Returns the full scriptPubKey: OP_RETURN OP_13 <payload pushes ≤ 520 bytes each>.
 */
export function encodeEdictRunestone(edicts: Edict[], pointer?: number): Uint8Array {
  const ints: number[] = [];
  if (pointer !== undefined) ints.push(...encodeVarint(BigInt(Tag.Pointer)), ...encodeVarint(BigInt(pointer)));
  const sorted = [...edicts].sort((a, b) => (a.id.block === b.id.block ? Number(a.id.tx - b.id.tx) : Number(a.id.block - b.id.block)));
  ints.push(...encodeVarint(BigInt(Tag.Body)));
  let prev = { block: 0n, tx: 0n };
  for (const e of sorted) {
    const bd = e.id.block - prev.block;
    const td = bd === 0n ? e.id.tx - prev.tx : e.id.tx;
    ints.push(...encodeVarint(bd), ...encodeVarint(td), ...encodeVarint(e.amount), ...encodeVarint(BigInt(e.output)));
    prev = e.id;
  }
  const out: number[] = [OP_RETURN, OP_13];
  for (let i = 0; i < ints.length; i += 520) {
    const chunk = ints.slice(i, i + 520);
    if (chunk.length <= 75) out.push(chunk.length);
    else if (chunk.length <= 255) out.push(0x4c, chunk.length);
    else out.push(0x4d, chunk.length & 0xff, chunk.length >> 8);
    out.push(...chunk);
  }
  return Uint8Array.from(out);
}
