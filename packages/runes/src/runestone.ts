import { MAX_NAME_LENGTH, RESERVED, formatSpacedName, intToName, nameToInt } from "./name";

export const U128_MAX = (1n << 128n) - 1n;
const U64_MAX = (1n << 64n) - 1n;
export const MAX_DIVISIBILITY = 38;

export interface Terms {
  /** Atoms per mint. */
  amount?: bigint;
  /** Number of mints. */
  cap?: bigint;
  heightStart?: bigint;
  heightEnd?: bigint;
  /** Block offsets relative to the etching. */
  offsetStart?: bigint;
  offsetEnd?: bigint;
}

export interface Etching {
  name: string;
  spacers: number;
  divisibility: number;
  /** A single Unicode code point. */
  symbol?: string;
  /** Atoms allocated to the etcher. */
  premine: bigint;
  terms?: Terms;
  turbo: boolean;
  /** Output receiving unallocated runes (the premine). */
  pointer?: number;
}

const FLAG = { etching: 1n, terms: 2n, turbo: 4n };
const TAG = { divisibility: 1n, flags: 2n, spacers: 3n, rune: 4n, symbol: 5n, premine: 6n, cap: 8n, amount: 10n, heightStart: 12n, heightEnd: 14n, offsetStart: 16n, offsetEnd: 18n, pointer: 22n };
const TERM_TAGS = ["amount", "cap", "heightStart", "heightEnd", "offsetStart", "offsetEnd"] as const;

/** One contiguous piece of the script, kept separate so a UI can explain it. */
export interface Segment {
  field: string;
  hex: string;
  value: string;
}

const hex = (bytes: number[]) => bytes.map((b) => b.toString(16).padStart(2, "0")).join("");

export function varint(value: bigint): number[] {
  const out: number[] = [];
  while (value >> 7n) {
    out.push(Number(value & 127n) | 128);
    value >>= 7n;
  }
  out.push(Number(value));
  return out;
}

export const maxSupply = (e: Pick<Etching, "premine" | "terms">) => e.premine + (e.terms?.amount ?? 0n) * (e.terms?.cap ?? 0n);

/** Throws if indexers would treat the etching as malformed or if it could never have supply. */
export function assertEtching(e: Etching): void {
  if (!e.name) throw new Error("Give your rune a name");
  if (e.name.length > MAX_NAME_LENGTH || nameToInt(e.name) >= RESERVED) throw new Error(`Names have at most ${MAX_NAME_LENGTH} letters`);
  if (!Number.isInteger(e.divisibility) || e.divisibility < 0 || e.divisibility > MAX_DIVISIBILITY) throw new Error(`Decimals must be 0–${MAX_DIVISIBILITY}`);
  if (e.symbol !== undefined && [...e.symbol].length !== 1) throw new Error("The symbol is a single character");
  for (const k of ["heightStart", "heightEnd", "offsetStart", "offsetEnd"] as const) if ((e.terms?.[k] ?? 0n) > U64_MAX) throw new Error("Mint window is too large");
  const supply = maxSupply(e);
  if (supply === 0n) throw new Error("Supply is zero: add a premine or an open mint");
  if (supply > U128_MAX) throw new Error("Total supply is too large for the protocol (max 2¹²⁸ − 1 units)");
}

/** Encodes an etching as script segments, in the same order as the reference implementation. */
export function encodeEtching(e: Etching): Segment[] {
  assertEtching(e);
  const body: Segment[] = [];
  const put = (field: string, tag: bigint, n: bigint, value: string) => body.push({ field, hex: hex([...varint(tag), ...varint(n)]), value });

  put("Flags", TAG.flags, FLAG.etching | (e.terms ? FLAG.terms : 0n) | (e.turbo ? FLAG.turbo : 0n), ["etching", e.terms && "terms", e.turbo && "turbo"].filter(Boolean).join(" + "));
  put("Name", TAG.rune, nameToInt(e.name), e.name);
  if (e.divisibility) put("Decimals", TAG.divisibility, BigInt(e.divisibility), String(e.divisibility));
  if (e.spacers) put("Spacers", TAG.spacers, BigInt(e.spacers), formatSpacedName(e));
  if (e.symbol) put("Symbol", TAG.symbol, BigInt(e.symbol.codePointAt(0)!), e.symbol);
  if (e.premine) put("Premine", TAG.premine, e.premine, `${e.premine} units`);
  const labels = { amount: "Per mint", cap: "Mint cap", heightStart: "Opens at", heightEnd: "Closes at", offsetStart: "Opens after", offsetEnd: "Closes after" };
  const units = { amount: "units", cap: "mints", heightStart: "block height", heightEnd: "block height", offsetStart: "blocks", offsetEnd: "blocks" };
  for (const k of TERM_TAGS) {
    const v = e.terms?.[k];
    if (v !== undefined) put(labels[k], TAG[k], v, `${v} ${units[k]}`);
  }
  if (e.pointer !== undefined) put("Pointer", TAG.pointer, BigInt(e.pointer), `output ${e.pointer}`);

  const size = body.reduce((n, s) => n + s.hex.length / 2, 0);
  // Direct pushes stop at 75 bytes. An etching never reaches 256, so OP_PUSHDATA1 covers the rest.
  const push = size <= 75 ? [size] : [0x4c, size];
  return [{ field: "Runestone header", hex: hex([0x6a, 0x5d, ...push]), value: `OP_RETURN OP_13, then ${size} bytes` }, ...body];
}

export const toScriptHex = (segments: Segment[]) => segments.map((s) => s.hex).join("");

/** Data committed in the tapscript of the commit transaction: the name, little-endian, without trailing zeros. */
export function commitmentHex(name: string): string {
  const out: number[] = [];
  for (let n = nameToInt(name); n > 0n; n >>= 8n) out.push(Number(n & 255n));
  return hex(out);
}

/**
 * Decodes a single-push runestone script containing an etching. Returns null when it is not one.
 * This is not a full indexer: edicts, mints and cenotaph rules are out of scope.
 */
export function decodeEtching(scriptHex: string): Etching | null {
  const b = (scriptHex.match(/../g) ?? []).map((h) => parseInt(h, 16));
  if (b[0] !== 0x6a || b[1] !== 0x5d) return null;
  const long = b[2] === 0x4c;
  const start = long ? 4 : 3;
  const len = long ? b[3] : b[2];
  if (len === undefined || (!long && len > 75) || b.length !== start + len) return null;

  const ints: bigint[] = [];
  for (let i = start; i < b.length; ) {
    let n = 0n;
    for (let shift = 0n; ; shift += 7n) {
      const byte = b[i++];
      if (byte === undefined || shift > 126n) return null;
      n |= BigInt(byte & 127) << shift;
      if (byte < 128) break;
    }
    ints.push(n);
  }
  const f = new Map<bigint, bigint>();
  for (let i = 0; i + 1 < ints.length && ints[i] !== 0n; i += 2) if (!f.has(ints[i]!)) f.set(ints[i]!, ints[i + 1]!);

  const flags = f.get(TAG.flags) ?? 0n;
  const rune = f.get(TAG.rune);
  if (!(flags & FLAG.etching) || rune === undefined) return null;
  const symbol = f.get(TAG.symbol);
  const pointer = f.get(TAG.pointer);
  const terms: Terms = {};
  for (const k of TERM_TAGS) if (f.has(TAG[k])) terms[k] = f.get(TAG[k]);
  return {
    name: intToName(rune),
    spacers: Number(f.get(TAG.spacers) ?? 0n),
    divisibility: Number(f.get(TAG.divisibility) ?? 0n),
    symbol: symbol !== undefined && symbol <= 0x10ffffn ? String.fromCodePoint(Number(symbol)) : undefined,
    premine: f.get(TAG.premine) ?? 0n,
    terms: flags & FLAG.terms ? terms : undefined,
    turbo: Boolean(flags & FLAG.turbo),
    pointer: pointer === undefined ? undefined : Number(pointer),
  };
}
