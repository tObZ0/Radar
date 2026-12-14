import { OP_13, OP_RETURN, instructions } from "./script";
import type { Transaction } from "./tx";
import { MAX_DIVISIBILITY, MAX_SPACERS, type RuneId, newRuneId, nextRuneId } from "./rune";
import { U128_MAX, VarintError, decodeVarints } from "./varint";

/** Tags (ord `runestone::tag`). Even tags are mandatory: unknown even tags make a cenotaph. */
export const Tag = {
  Body: 0n,
  Flags: 2n,
  Rune: 4n,
  Premine: 6n,
  Cap: 8n,
  Amount: 10n,
  HeightStart: 12n,
  HeightEnd: 14n,
  OffsetStart: 16n,
  OffsetEnd: 18n,
  Mint: 20n,
  Pointer: 22n,
  Cenotaph: 126n,
  Divisibility: 1n,
  Spacers: 3n,
  Symbol: 5n,
  Nop: 127n,
} as const;

export const Flag = { Etching: 0n, Terms: 1n, Turbo: 2n, Cenotaph: 127n } as const;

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

export interface Edict {
  id: RuneId;
  amount: bigint;
  output: number;
}

export interface Terms {
  amount: bigint | null;
  cap: bigint | null;
  heightStart: bigint | null;
  heightEnd: bigint | null;
  offsetStart: bigint | null;
  offsetEnd: bigint | null;
}

export interface Etching {
  divisibility: number | null;
  premine: bigint | null;
  rune: bigint | null;
  spacers: number | null;
  symbol: string | null;
  terms: Terms | null;
  turbo: boolean;
}

export interface Runestone {
  type: "runestone";
  edicts: Edict[];
  etching: Etching | null;
  mint: RuneId | null;
  pointer: number | null;
}

export interface Cenotaph {
  type: "cenotaph";
  flaws: Flaw[];
  /** Rune named by an etching in the cenotaph, if any (it is created, unmintable, supply 0). */
  etching: bigint | null;
  mint: RuneId | null;
}

export type Artifact = Runestone | Cenotaph;

type Payload = { valid: true; data: Uint8Array } | { valid: false; flaw: Flaw };

/** First OP_RETURN OP_13 output's payload (concatenated data pushes). */
function payload(tx: Transaction): Payload | null {
  for (const out of tx.outputs) {
    const it = instructions(out.scriptPubKey);
    const first = it.next();
    if (first.done || first.value.kind !== "op" || first.value.op !== OP_RETURN) continue;
    const second = it.next();
    if (second.done || second.value.kind !== "op" || second.value.op !== OP_13) continue;
    const chunks: Uint8Array[] = [];
    for (const ins of it) {
      if (ins.kind === "push") chunks.push(ins.data);
      else if (ins.kind === "op") return { valid: false, flaw: "opcode" };
      else return { valid: false, flaw: "invalid_script" };
    }
    const len = chunks.reduce((n, c) => n + c.length, 0);
    const data = new Uint8Array(len);
    let o = 0;
    for (const c of chunks) {
      data.set(c, o);
      o += c.length;
    }
    return { valid: true, data };
  }
  return null;
}

/** Multimap of tag -> values preserving order, with ord's `take` semantics. */
class Fields {
  private m = new Map<bigint, bigint[]>();
  push(tag: bigint, v: bigint) {
    const a = this.m.get(tag);
    if (a) a.push(v);
    else this.m.set(tag, [v]);
  }
  /** Takes N values for `tag` if present and `fn` accepts them; otherwise leaves them in place. */
  take<T>(tag: bigint, n: number, fn: (vals: bigint[]) => T | null): T | null {
    const a = this.m.get(tag);
    if (!a || a.length < n) return null;
    const vals = a.slice(0, n);
    const r = fn(vals);
    if (r === null) return null;
    a.splice(0, n);
    if (a.length === 0) this.m.delete(tag);
    return r;
  }
  hasEvenTag() {
    for (const k of this.m.keys()) if (k % 2n === 0n) return true;
    return false;
  }
}

const U64_MAX = (1n << 64n) - 1n;
const u64 = (v: bigint) => (v <= U64_MAX ? v : null);

function takeFlag(state: { flags: bigint }, bit: bigint): boolean {
  const mask = 1n << bit;
  const set = (state.flags & mask) !== 0n;
  state.flags &= ~mask;
  return set;
}

/** Decodes a transaction's runestone exactly as ord's `Runestone::decipher`. Null when none is present. */
export function decipher(tx: Transaction): Artifact | null {
  const p = payload(tx);
  if (!p) return null;
  if (!p.valid) return { type: "cenotaph", flaws: [p.flaw], etching: null, mint: null };

  let integers: bigint[];
  try {
    integers = decodeVarints(p.data);
  } catch (e) {
    if (e instanceof VarintError) return { type: "cenotaph", flaws: ["varint"], etching: null, mint: null };
    throw e;
  }

  const flaws = new Set<Flaw>();
  const edicts: Edict[] = [];
  const fields = new Fields();

  for (let i = 0; i < integers.length; i += 2) {
    const tag = integers[i]!;
    if (tag === Tag.Body) {
      let id: RuneId = { block: 0n, tx: 0 };
      for (let j = i + 1; j < integers.length; j += 4) {
        if (j + 4 > integers.length) {
          flaws.add("trailing_integers");
          break;
        }
        const next = nextRuneId(id, integers[j]!, integers[j + 1]!);
        if (!next) {
          flaws.add("edict_rune_id");
          break;
        }
        const output = integers[j + 3]!;
        if (output > 0xffff_ffffn || output > BigInt(tx.outputs.length)) {
          flaws.add("edict_output");
          break;
        }
        id = next;
        edicts.push({ id: next, amount: integers[j + 2]!, output: Number(output) });
      }
      break;
    }
    const value = integers[i + 1];
    if (value === undefined) {
      flaws.add("truncated_field");
      break;
    }
    fields.push(tag, value);
  }

  const st = { flags: fields.take(Tag.Flags, 1, ([f]) => f!) ?? 0n };

  let etching: Etching | null = null;
  if (takeFlag(st, Flag.Etching)) {
    const divisibility = fields.take(Tag.Divisibility, 1, ([d]) => (d! <= BigInt(MAX_DIVISIBILITY) ? Number(d) : null));
    const premine = fields.take(Tag.Premine, 1, ([v]) => v!);
    const rune = fields.take(Tag.Rune, 1, ([v]) => v!);
    const spacers = fields.take(Tag.Spacers, 1, ([s]) => (s! <= BigInt(MAX_SPACERS) ? Number(s) : null));
    const symbol = fields.take(Tag.Symbol, 1, ([s]) => {
      if (s! > 0x10ffffn) return null;
      const cp = Number(s);
      if (cp >= 0xd800 && cp <= 0xdfff) return null; // surrogates are not valid chars
      return String.fromCodePoint(cp);
    });
    let terms: Terms | null = null;
    if (takeFlag(st, Flag.Terms)) {
      terms = {
        cap: fields.take(Tag.Cap, 1, ([v]) => v!),
        heightStart: fields.take(Tag.HeightStart, 1, ([v]) => u64(v!)),
        heightEnd: fields.take(Tag.HeightEnd, 1, ([v]) => u64(v!)),
        amount: fields.take(Tag.Amount, 1, ([v]) => v!),
        offsetStart: fields.take(Tag.OffsetStart, 1, ([v]) => u64(v!)),
        offsetEnd: fields.take(Tag.OffsetEnd, 1, ([v]) => u64(v!)),
      };
    }
    const turbo = takeFlag(st, Flag.Turbo);
    etching = { divisibility, premine, rune, spacers, symbol, terms, turbo };
  }

  const mint = fields.take(Tag.Mint, 2, ([b, t]) => newRuneId(b!, t!));
  const pointer = fields.take(Tag.Pointer, 1, ([v]) => (v! <= 0xffff_ffffn && v! < BigInt(tx.outputs.length) ? Number(v) : null));

  if (etching && etchingSupply(etching) === null) flaws.add("supply_overflow");
  if (st.flags !== 0n) flaws.add("unrecognized_flag");
  if (fields.hasEvenTag()) flaws.add("unrecognized_even_tag");

  if (flaws.size > 0) return { type: "cenotaph", flaws: [...flaws], etching: etching?.rune ?? null, mint };
  return { type: "runestone", edicts, etching, mint, pointer };
}

/** premine + cap × amount, or null on u128 overflow. */
export function etchingSupply(e: Etching): bigint | null {
  const premine = e.premine ?? 0n;
  const cap = e.terms?.cap ?? 0n;
  const amount = e.terms?.amount ?? 0n;
  const s = premine + cap * amount;
  return s > U128_MAX ? null : s;
}
