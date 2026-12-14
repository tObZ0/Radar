// Runes protocol primitives (ord-compatible): names, spacers, LEB128 varints,
// runestone encipher/decipher and the tapscript name commitment.
// Pure ES module: runs unchanged in Node and in the browser.

export const TAG = {
  Body: 0n, Divisibility: 1n, Flags: 2n, Spacers: 3n, Rune: 4n, Symbol: 5n,
  Premine: 6n, Cap: 8n, Amount: 10n, HeightStart: 12n, HeightEnd: 14n,
  OffsetStart: 16n, OffsetEnd: 18n, Mint: 20n, Pointer: 22n, Cenotaph: 126n, Nop: 127n,
};
export const FLAG = { Etching: 1n, Terms: 2n, Turbo: 4n };
export const U128_MAX = (1n << 128n) - 1n;
export const MAX_DIVISIBILITY = 38;
export const FIRST_RUNE_HEIGHT = 840000;
const HALVING = 210000;
const UNLOCK_INTERVAL = HALVING / 12; // 17,500 blocks
// Names >= this value are reserved by the protocol (27+ letters).
export const RESERVED = 6402364363415443603228541259936211926n;

const A = 65;

export function runeToBigInt(name) {
  if (!/^[A-Z]{1,28}$/.test(name)) throw new Error('rune name must be 1-28 letters A-Z');
  let x = 0n;
  for (let i = 0; i < name.length; i++) {
    if (i > 0) x += 1n;
    x = x * 26n + BigInt(name.charCodeAt(i) - A);
  }
  if (x > U128_MAX) throw new Error('rune name overflows u128');
  return x;
}

export function bigIntToRune(n) {
  let x = BigInt(n);
  if (x === U128_MAX) return 'BCGDENLQRQWDSLRUGSNLBTMFIJAV';
  x += 1n;
  let s = '';
  while (x > 0n) {
    s = String.fromCharCode(A + Number((x - 1n) % 26n)) + s;
    x = (x - 1n) / 26n;
  }
  return s;
}

// "UNCOMMON•GOODS" or "UNCOMMON.GOODS" -> { name: "UNCOMMONGOODS", spacers: 128 }
export function parseSpaced(input) {
  const raw = String(input).trim().toUpperCase();
  let name = '', spacers = 0;
  for (const ch of raw) {
    if (ch === '•' || ch === '.') {
      if (!name) throw new Error('a spacer cannot lead the name');
      const bit = 1 << (name.length - 1);
      if (spacers & bit) throw new Error('double spacer');
      spacers |= bit;
    } else if (/[A-Z]/.test(ch)) name += ch;
    else throw new Error(`invalid character "${ch}"`);
  }
  if (!name) throw new Error('empty rune name');
  if (spacers & (1 << (name.length - 1))) throw new Error('a spacer cannot trail the name');
  runeToBigInt(name);
  return { name, spacers };
}

export function spaced(name, spacers = 0) {
  let s = '';
  for (let i = 0; i < name.length; i++) {
    s += name[i];
    if (spacers & (1 << i)) s += '•';
  }
  return s;
}

// Minimum name length that can be etched at a block height (names unlock
// one letter every 17,500 blocks after 840,000).
export function minimumLength(height) {
  const offset = height + 1;
  if (offset < FIRST_RUNE_HEIGHT) return 13;
  const steps = Math.floor((offset - FIRST_RUNE_HEIGHT) / UNLOCK_INTERVAL);
  return Math.max(1, 13 - steps);
}

// Height estimate from wall-clock time, for when no node is reachable.
export function estimateHeight(date = new Date()) {
  const anchor = Date.UTC(2024, 3, 20, 0, 9, 27); // block 840,000
  return FIRST_RUNE_HEIGHT + Math.floor((date.getTime() - anchor) / 600000);
}

export function encodeVarint(value) {
  let n = BigInt(value);
  if (n < 0n || n > U128_MAX) throw new Error('varint out of range');
  const out = [];
  while (n >> 7n > 0n) {
    out.push(Number(n & 0x7fn) | 0x80);
    n >>= 7n;
  }
  out.push(Number(n));
  return out;
}

export function decodeVarint(bytes, start = 0) {
  let n = 0n, shift = 0n, i = start;
  for (;;) {
    if (i >= bytes.length) throw new Error('truncated varint');
    if (shift > 127n) throw new Error('varint overlong');
    const b = bytes[i++];
    n |= BigInt(b & 0x7f) << shift;
    if (!(b & 0x80)) return [n, i];
    shift += 7n;
  }
}

/**
 * Build a runestone payload for an etching.
 * etching: { name, spacers, divisibility, symbol, premine, turbo,
 *            terms: { amount, cap, height:[start,end], offset:[start,end] } }
 */
export function encipher(etching) {
  const { name, spacers = 0, divisibility = 0, symbol, premine = 0n, turbo = false, terms, pointer } = etching;
  if (divisibility < 0 || divisibility > MAX_DIVISIBILITY) throw new Error('divisibility must be 0-38');
  const rune = runeToBigInt(name);
  if (rune >= RESERVED) throw new Error('reserved rune name');
  if (terms) {
    const supply = BigInt(premine) + BigInt(terms.cap ?? 0) * BigInt(terms.amount ?? 0);
    if (supply > U128_MAX) throw new Error('supply overflows u128');
  }
  let flags = FLAG.Etching;
  if (terms) flags |= FLAG.Terms;
  if (turbo) flags |= FLAG.Turbo;

  const out = [];
  const field = (tag, v) => { if (v !== undefined && v !== null) out.push(...encodeVarint(tag), ...encodeVarint(v)); };
  field(TAG.Flags, flags);
  field(TAG.Rune, rune);
  if (divisibility) field(TAG.Divisibility, divisibility);
  if (spacers) field(TAG.Spacers, spacers);
  if (symbol) field(TAG.Symbol, symbol.codePointAt(0));
  if (BigInt(premine)) field(TAG.Premine, premine);
  if (terms) {
    field(TAG.Amount, terms.amount);
    field(TAG.Cap, terms.cap);
    field(TAG.HeightStart, terms.height?.[0]);
    field(TAG.HeightEnd, terms.height?.[1]);
    field(TAG.OffsetStart, terms.offset?.[0]);
    field(TAG.OffsetEnd, terms.offset?.[1]);
  }
  field(TAG.Pointer, pointer);
  return Uint8Array.from(out);
}

// OP_RETURN OP_13 <pushes of payload, 520-byte chunks>
export function runestoneScript(payload) {
  const s = [0x6a, 0x5d];
  for (let i = 0; i < payload.length; i += 520) {
    const chunk = payload.slice(i, i + 520);
    const n = chunk.length;
    if (n <= 75) s.push(n);
    else if (n <= 255) s.push(0x4c, n);
    else s.push(0x4d, n & 0xff, n >> 8);
    s.push(...chunk);
  }
  return Uint8Array.from(s);
}

export function decipher(script) {
  if (script[0] !== 0x6a || script[1] !== 0x5d) throw new Error('not a runestone');
  const payload = [];
  let i = 2;
  while (i < script.length) {
    let n = script[i++];
    if (n === 0x4c) n = script[i++];
    else if (n === 0x4d) { n = script[i] | (script[i + 1] << 8); i += 2; }
    else if (n > 75) throw new Error('unsupported opcode in runestone');
    payload.push(...script.slice(i, i + n));
    i += n;
  }
  const fields = {};
  let j = 0;
  while (j < payload.length) {
    let tag, val;
    [tag, j] = decodeVarint(payload, j);
    if (tag === TAG.Body) break;
    [val, j] = decodeVarint(payload, j);
    (fields[tag] ??= []).push(val);
  }
  const get = (t) => fields[t]?.[0];
  const flags = get(TAG.Flags) ?? 0n;
  const rune = get(TAG.Rune);
  const out = { flags: Number(flags) };
  if (flags & FLAG.Etching) {
    out.etching = {
      name: rune !== undefined ? bigIntToRune(rune) : null,
      spacers: Number(get(TAG.Spacers) ?? 0n),
      divisibility: Number(get(TAG.Divisibility) ?? 0n),
      symbol: get(TAG.Symbol) !== undefined ? String.fromCodePoint(Number(get(TAG.Symbol))) : null,
      premine: get(TAG.Premine) ?? 0n,
      turbo: Boolean(flags & FLAG.Turbo),
    };
    if (flags & FLAG.Terms) {
      out.etching.terms = {
        amount: get(TAG.Amount) ?? null,
        cap: get(TAG.Cap) ?? null,
        height: [get(TAG.HeightStart) ?? null, get(TAG.HeightEnd) ?? null],
        offset: [get(TAG.OffsetStart) ?? null, get(TAG.OffsetEnd) ?? null],
      };
    }
  }
  return out;
}

// The bytes an etcher must reveal in a taproot witness 6+ blocks after commit:
// the rune value, little-endian, trailing zero bytes stripped.
export function commitment(name) {
  let n = runeToBigInt(name);
  const out = [];
  while (n > 0n) { out.push(Number(n & 0xffn)); n >>= 8n; }
  return Uint8Array.from(out);
}

export const toHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const fromHex = (h) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
