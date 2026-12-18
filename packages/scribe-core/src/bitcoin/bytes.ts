import { createHash } from "node:crypto";

export const hexToBytes = (hex: string): Uint8Array => {
  const h = hex.trim();
  if (h.length % 2 !== 0 || /[^0-9a-fA-F]/.test(h)) throw new Error("invalid hex");
  return Uint8Array.from(Buffer.from(h, "hex"));
};

export const bytesToHex = (b: Uint8Array): string => Buffer.from(b).toString("hex");

/** Bitcoin displays hashes (txid, block hash) byte-reversed. */
export const reverseHex = (b: Uint8Array): string => bytesToHex(Uint8Array.from(b).reverse());

export const sha256 = (b: Uint8Array): Uint8Array => Uint8Array.from(createHash("sha256").update(b).digest());
export const sha256d = (b: Uint8Array): Uint8Array => sha256(sha256(b));

/** Sequential little-endian reader over a byte buffer with bounds checks. */
export class Reader {
  pos = 0;
  constructor(readonly buf: Uint8Array) {}

  get remaining() {
    return this.buf.length - this.pos;
  }

  bytes(n: number): Uint8Array {
    if (n < 0 || this.pos + n > this.buf.length) throw new RangeError(`read past end (${n} bytes at ${this.pos})`);
    const out = this.buf.subarray(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }

  u8(): number {
    return this.bytes(1)[0]!;
  }

  u32(): number {
    const b = this.bytes(4);
    return (b[0]! | (b[1]! << 8) | (b[2]! << 16) | (b[3]! << 24)) >>> 0;
  }

  i32(): number {
    return this.u32() | 0;
  }

  u64(): bigint {
    const b = this.bytes(8);
    let v = 0n;
    for (let i = 7; i >= 0; i--) v = (v << 8n) | BigInt(b[i]!);
    return v;
  }

  /** Bitcoin CompactSize integer. */
  varint(): number {
    const first = this.u8();
    if (first < 0xfd) return first;
    if (first === 0xfd) {
      const b = this.bytes(2);
      return b[0]! | (b[1]! << 8);
    }
    if (first === 0xfe) return this.u32();
    const v = this.u64();
    if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("varint too large");
    return Number(v);
  }

  varbytes(): Uint8Array {
    return this.bytes(this.varint());
  }
}

/** Number of bytes a CompactSize integer occupies. */
export const varintSize = (n: number) => (n < 0xfd ? 1 : n <= 0xffff ? 3 : n <= 0xffffffff ? 5 : 9);
