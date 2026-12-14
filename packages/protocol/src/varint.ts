export const U128_MAX = (1n << 128n) - 1n;

export class VarintError extends Error {
  constructor(readonly kind: "overlong" | "overflow" | "unterminated") {
    super(`varint ${kind}`);
  }
}

/** LEB128 encoding of a u128, as used by runestones. */
export function encodeVarint(n: bigint): Uint8Array {
  if (n < 0n || n > U128_MAX) throw new RangeError("varint out of u128 range");
  const out: number[] = [];
  while (n >> 7n > 0n) {
    out.push(Number(n & 0x7fn) | 0x80);
    n >>= 7n;
  }
  out.push(Number(n));
  return Uint8Array.from(out);
}

/** Decodes one varint, mirroring ord's `varint::decode` error rules. */
export function decodeVarint(buf: Uint8Array, offset = 0): [value: bigint, length: number] {
  let n = 0n;
  for (let i = 0; offset + i < buf.length; i++) {
    if (i > 18) throw new VarintError("overlong");
    const byte = buf[offset + i]!;
    const value = BigInt(byte & 0x7f);
    if (i === 18 && (value & 0b0111_1100n) !== 0n) throw new VarintError("overflow");
    n |= value << BigInt(7 * i);
    if ((byte & 0x80) === 0) return [n, i + 1];
  }
  throw new VarintError("unterminated");
}

export function decodeVarints(buf: Uint8Array): bigint[] {
  const out: bigint[] = [];
  let i = 0;
  while (i < buf.length) {
    const [v, len] = decodeVarint(buf, i);
    out.push(v);
    i += len;
  }
  return out;
}
