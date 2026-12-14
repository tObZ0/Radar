import type { Network } from "./address";
import { U128_MAX } from "./varint";

/** STEPS[n] = Σ 26^k for k=1..n — the first rune value with n+1 letters. */
export const STEPS: readonly bigint[] = (() => {
  const out = [0n];
  let s = 0n;
  for (let i = 1; i <= 27; i++) {
    s += 26n ** BigInt(i);
    out.push(s);
  }
  return out;
})();

export const RESERVED_RUNE = STEPS[26]!;
export const SUBSIDY_HALVING_INTERVAL = 210_000;
export const COMMIT_CONFIRMATIONS = 6;
export const MAX_DIVISIBILITY = 38;
export const MAX_SPACERS = 0b0000_0111_1111_1111_1111_1111_1111_1111;
export const SPACER = "•";

export function firstRuneHeight(network: Network): number {
  switch (network) {
    case "mainnet":
      return 840_000;
    case "testnet":
      return 2_520_000;
    case "signet":
    case "regtest":
      return 0;
  }
}

/** Rune name (A..Z) from its integer value, per ord's `Display for Rune`. */
export function runeToName(value: bigint): string {
  if (value === U128_MAX) return "BCGDENLQRQWDSLRUGSNLBTMFIJAV";
  let n = value + 1n;
  let out = "";
  while (n > 0n) {
    out = String.fromCharCode(65 + Number((n - 1n) % 26n)) + out;
    n = (n - 1n) / 26n;
  }
  return out;
}

export function nameToRune(name: string): bigint {
  if (!/^[A-Z]+$/.test(name)) throw new Error("rune name must be A-Z");
  let x = 0n;
  for (let i = 0; i < name.length; i++) {
    if (i > 0) x += 1n;
    x = x * 26n + BigInt(name.charCodeAt(i) - 65);
    if (x > U128_MAX) throw new Error("rune name out of range");
  }
  return x;
}

export function spacedName(name: string, spacers: bigint | number): string {
  const s = BigInt(spacers);
  let out = "";
  for (let i = 0; i < name.length; i++) {
    out += name[i];
    if (i < name.length - 1 && (s >> BigInt(i)) & 1n) out += SPACER;
  }
  return out;
}

/** Parses "DOG•GO•TO•THE•MOON" (also accepts "." as spacer) into name + spacers bitfield. */
export function parseSpacedName(input: string): { name: string; spacers: number } {
  let name = "";
  let spacers = 0;
  for (const c of input.trim().toUpperCase()) {
    if (c >= "A" && c <= "Z") name += c;
    else if (c === "•" || c === ".") {
      if (!name) throw new Error("leading spacer");
      const bit = 1 << (name.length - 1);
      if (spacers & bit) throw new Error("double spacer");
      spacers |= bit;
    } else throw new Error(`invalid character ${c}`);
  }
  if (!name) throw new Error("empty rune name");
  if (name.length > 28) throw new Error("rune name too long");
  if (spacers >>> (name.length - 1) !== 0) throw new Error("trailing spacer");
  return { name, spacers };
}

export function isReserved(rune: bigint): boolean {
  return rune >= RESERVED_RUNE;
}

export function reservedRune(block: bigint, tx: number): bigint {
  return RESERVED_RUNE + ((block << 32n) | BigInt(tx));
}

/** Minimum unlocked rune value at a height (ord `Rune::minimum_at_height`). */
export function minimumRuneAtHeight(network: Network, height: number): bigint {
  const offset = height + 1;
  const INTERVAL = SUBSIDY_HALVING_INTERVAL / 12;
  const start = firstRuneHeight(network);
  const end = start + SUBSIDY_HALVING_INTERVAL;
  if (offset < start) return STEPS[12]!;
  if (offset >= end) return 0n;
  const progress = offset - start;
  const length = 12 - Math.floor(progress / INTERVAL);
  const hi = STEPS[length]!;
  const lo = STEPS[length - 1]!;
  const remainder = BigInt(progress % INTERVAL);
  return hi - ((hi - lo) * remainder) / BigInt(INTERVAL);
}

/** Commitment bytes: little-endian rune value with trailing zero bytes removed. */
export function runeCommitment(rune: bigint): Uint8Array {
  const out: number[] = [];
  let n = rune;
  for (let i = 0; i < 16; i++) {
    out.push(Number(n & 0xffn));
    n >>= 8n;
  }
  let end = out.length;
  while (end > 0 && out[end - 1] === 0) end--;
  return Uint8Array.from(out.slice(0, end));
}

// ───────────────────────────── RuneId

export interface RuneId {
  block: bigint;
  tx: number;
}

export const runeIdToString = (id: RuneId) => `${id.block}:${id.tx}`;

export function parseRuneId(s: string): RuneId | null {
  const m = /^(\d{1,20}):(\d{1,10})$/.exec(s.trim());
  if (!m) return null;
  const block = BigInt(m[1]!);
  const tx = Number(m[2]);
  if (block > 0xffff_ffff_ffff_ffffn || tx > 0xffff_ffff) return null;
  if (block === 0n && tx > 0) return null;
  return { block, tx };
}

const U64_MAX = (1n << 64n) - 1n;
const U32_MAX = 0xffff_ffffn;

/** ord `RuneId::new`: rejects block 0 with tx > 0. */
export function newRuneId(block: bigint, tx: bigint): RuneId | null {
  if (block > U64_MAX || tx > U32_MAX) return null;
  if (block === 0n && tx > 0n) return null;
  return { block, tx: Number(tx) };
}

/** ord `RuneId::next` — delta decoding used by edicts. */
export function nextRuneId(prev: RuneId, block: bigint, tx: bigint): RuneId | null {
  if (block > U64_MAX || tx > U32_MAX) return null;
  const nb = prev.block + block;
  if (nb > U64_MAX) return null;
  let nt: bigint;
  if (block === 0n) {
    nt = BigInt(prev.tx) + tx;
    if (nt > U32_MAX) return null;
  } else nt = tx;
  return newRuneId(nb, nt);
}

export function compareRuneId(a: RuneId, b: RuneId): number {
  return a.block === b.block ? a.tx - b.tx : a.block < b.block ? -1 : 1;
}

// ───────────────────────────── Amount formatting (divisibility)

/** Raw integer amount → decimal string using divisibility (no float rounding). */
export function formatAmount(raw: bigint, divisibility: number): string {
  const neg = raw < 0n;
  const v = neg ? -raw : raw;
  if (divisibility === 0) return (neg ? "-" : "") + v.toString();
  const s = v.toString().padStart(divisibility + 1, "0");
  const int = s.slice(0, s.length - divisibility);
  const frac = s.slice(s.length - divisibility).replace(/0+$/, "");
  return (neg ? "-" : "") + int + (frac ? "." + frac : "");
}

/** Decimal string → raw integer amount; rejects more fractional digits than divisibility. */
export function parseAmount(decimal: string, divisibility: number): bigint {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(decimal.trim());
  if (!m) throw new Error("invalid amount");
  const frac = m[2] ?? "";
  if (frac.length > divisibility) throw new Error(`at most ${divisibility} decimal places`);
  return BigInt(m[1]! + frac.padEnd(divisibility, "0"));
}
