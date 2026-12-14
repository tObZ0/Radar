import { createHash } from "node:crypto";

export function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) throw new Error("invalid hex");
  return Uint8Array.from(Buffer.from(hex, "hex"));
}

export function bytesToHex(b: Uint8Array): string {
  return Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString("hex");
}

export function sha256(b: Uint8Array): Uint8Array {
  return new Uint8Array(createHash("sha256").update(b).digest());
}

export function sha256d(b: Uint8Array): Uint8Array {
  return sha256(sha256(b));
}

/** Bitcoin displays hashes (txid, block hash) byte-reversed. */
export function hashToHex(b: Uint8Array): string {
  return bytesToHex(Uint8Array.from(b).reverse());
}

export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Sequential little-endian reader over a byte buffer. Throws on truncation. */
export class Reader {
  pos = 0;
  constructor(readonly buf: Uint8Array) {}

  get remaining() {
    return this.buf.length - this.pos;
  }

  bytes(n: number): Uint8Array {
    if (n < 0 || this.pos + n > this.buf.length) throw new Error("unexpected end of data");
    const out = this.buf.subarray(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }

  u8(): number {
    return this.bytes(1)[0]!;
  }

  u32(): number {
    const b = this.bytes(4);
    return (b[0]! | (b[1]! << 8) | (b[2]! << 16)) + b[3]! * 0x1000000;
  }

  u64(): bigint {
    const b = this.bytes(8);
    let n = 0n;
    for (let i = 7; i >= 0; i--) n = (n << 8n) | BigInt(b[i]!);
    return n;
  }

  /** Bitcoin CompactSize integer. */
  compactSize(): number {
    const first = this.u8();
    if (first < 0xfd) return first;
    if (first === 0xfd) {
      const b = this.bytes(2);
      return b[0]! | (b[1]! << 8);
    }
    if (first === 0xfe) return this.u32();
    const n = this.u64();
    if (n > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("compact size too large");
    return Number(n);
  }
}
