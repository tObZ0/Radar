/** Rune names: modified base-26 integers plus a spacer bitfield. Mirrors ordinals/ord `rune.rs` and `spaced_rune.rs`. */

export const SPACER = "•";
/** First reserved name (27 × "A"); anything at or above it cannot be chosen by an etcher. */
export const RESERVED = 6402364363415443603228541259936211926n;
export const MAX_NAME_LENGTH = 26;

const HALVING = 210_000;
/** Mainnet activation height. */
export const FIRST_RUNE_HEIGHT = HALVING * 4;
const UNLOCK_INTERVAL = HALVING / 12;

/** Integer value of a bare A–Z name. */
export function nameToInt(name: string): bigint {
  if (!/^[A-Z]+$/.test(name)) throw new Error("Rune names use the letters A–Z only");
  let x = 0n;
  for (let i = 0; i < name.length; i++) x = (i ? x + 1n : x) * 26n + BigInt(name.charCodeAt(i) - 65);
  return x;
}

export function intToName(value: bigint): string {
  let n = value + 1n;
  let out = "";
  while (n > 0n) {
    out = String.fromCharCode(65 + Number((n - 1n) % 26n)) + out;
    n = (n - 1n) / 26n;
  }
  return out;
}

export interface SpacedName {
  name: string;
  /** Bit i set = a spacer after letter i. */
  spacers: number;
}

/** Turns free typing into rune form: uppercase, separators become a single "•". A trailing spacer survives so typing can continue. */
export function sanitizeSpacedName(input: string): string {
  let letters = 0;
  let out = "";
  for (const c of input.toUpperCase()) {
    if (/[A-Z]/.test(c)) {
      if (letters === MAX_NAME_LENGTH) break;
      out += c;
      letters++;
    } else if (/[\s.•·_-]/.test(c) && letters && !out.endsWith(SPACER)) out += SPACER;
  }
  return out;
}

export function parseSpacedName(input: string): SpacedName {
  let name = "";
  let spacers = 0;
  for (const c of sanitizeSpacedName(input).replace(/•$/, "")) {
    if (c === SPACER) spacers |= 1 << (name.length - 1);
    else name += c;
  }
  return { name, spacers };
}

export function formatSpacedName({ name, spacers }: SpacedName): string {
  return [...name].map((c, i) => (i < name.length - 1 && spacers & (1 << i) ? c + SPACER : c)).join("");
}

/** Smallest "A…A" value with `length + 1` letters. */
const step = (length: number) => nameToInt("A".repeat(length + 1));

/** Lowest name value that may be etched in the mainnet block at `height`. */
export function minimumAtHeight(height: number): bigint {
  const offset = height + 1;
  if (offset < FIRST_RUNE_HEIGHT) return step(12);
  if (offset >= FIRST_RUNE_HEIGHT + HALVING) return 0n;
  const progress = offset - FIRST_RUNE_HEIGHT;
  const length = 12 - Math.floor(progress / UNLOCK_INTERVAL);
  const start = step(length);
  const end = step(length - 1);
  return start - ((start - end) * BigInt(progress % UNLOCK_INTERVAL)) / BigInt(UNLOCK_INTERVAL);
}

/** First mainnet block in which `name` may be etched. */
export function unlockHeight(name: string): number {
  const n = nameToInt(name);
  let lo = FIRST_RUNE_HEIGHT;
  let hi = FIRST_RUNE_HEIGHT + HALVING;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (minimumAtHeight(mid) <= n) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}
