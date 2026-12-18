/** Rune names: modified base-26 integers (A=0 … Z=25, AA=26 …), optional spacers (•). */
import { U128_MAX } from "./runestone";

export const FIRST_RUNE_HEIGHT = 840_000;
const UNLOCK_INTERVAL = 17_500; // SUBSIDY_HALVING_INTERVAL / 12
const RESERVED = 6402364363415443603228541259936211926n;

export function runeNameFromNumber(n: bigint): string {
  if (n === U128_MAX) return "BCGDENLQRQWDSLRUGSNLBTMFIJAV";
  let v = n + 1n;
  let out = "";
  while (v > 0n) {
    out = String.fromCharCode(65 + Number((v - 1n) % 26n)) + out;
    v = (v - 1n) / 26n;
  }
  return out;
}

export function runeNumberFromName(name: string): bigint | null {
  const s = name.replace(/[•.]/g, "").toUpperCase();
  if (!/^[A-Z]{1,28}$/.test(s)) return null;
  let x = 0n;
  for (let i = 0; i < s.length; i++) {
    if (i > 0) x += 1n;
    x = x * 26n + BigInt(s.charCodeAt(i) - 65);
    if (x > U128_MAX) return null;
  }
  return x;
}

export function applySpacers(name: string, spacers: number | null | undefined): string {
  if (!spacers) return name;
  let out = "";
  for (let i = 0; i < name.length; i++) {
    out += name[i];
    if (i < name.length - 1 && (spacers >>> i) & 1) out += "•";
  }
  return out;
}

/** Name assigned to an etching that does not specify one. */
export const reservedRune = (block: bigint, tx: bigint) => RESERVED + ((block << 32n) | tx);
export const isReserved = (n: bigint) => n >= RESERVED;

/**
 * Shortest rune name length that can be etched at `height`.
 * Names unlock one letter at a time every 17,500 blocks starting at 13 letters at 840,000.
 * (Approximation of ord's continuous schedule: returns the length band, not the exact threshold.)
 */
export function minimumNameLength(height: number): number {
  if (height < FIRST_RUNE_HEIGHT) return 13;
  const steps = Math.floor((height - FIRST_RUNE_HEIGHT) / UNLOCK_INTERVAL);
  return Math.max(1, 13 - steps);
}

/**
 * Rune 1:0 is hardcoded by the protocol (not etched in a transaction): UNCOMMON•GOODS,
 * mintable by anyone from block 840,000 to 1,050,000, 1 unit per mint, unlimited cap.
 */
export const GENESIS_RUNE = {
  runeId: "1:0",
  runeNumber: "2055900680524219742",
  name: "UNCOMMONGOODS",
  spacedName: "UNCOMMON•GOODS",
  symbol: "⧉",
  divisibility: 0,
  spacers: 128,
  premine: "0",
  terms: { amount: "1", cap: ((1n << 128n) - 1n).toString(), heightStart: "840000", heightEnd: "1050000", offsetStart: null, offsetEnd: null },
  turbo: true,
  cenotaph: false,
  reservedName: false,
  commitmentInput: null,
  nameCheck: "ok",
  txid: "0000000000000000000000000000000000000000000000000000000000000000",
  txIndex: 0,
} as const;
