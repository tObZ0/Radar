import { Reader, hashToHex, sha256d } from "./bytes";

export interface TxIn {
  /** Previous output txid (display hex). All zeros for coinbase. */
  prevTxid: string;
  prevVout: number;
  scriptSig: Uint8Array;
  sequence: number;
  witness: Uint8Array[];
}

export interface TxOut {
  value: bigint;
  scriptPubKey: Uint8Array;
}

export interface Transaction {
  txid: string;
  version: number;
  inputs: TxIn[];
  outputs: TxOut[];
  locktime: number;
}

export interface BlockHeader {
  hash: string;
  version: number;
  prevHash: string;
  merkleRoot: string;
  time: number;
  bits: number;
  nonce: number;
}

export interface Block {
  header: BlockHeader;
  transactions: Transaction[];
}

const NULL_TXID = "0".repeat(64);

export function isCoinbaseInput(i: TxIn): boolean {
  return i.prevTxid === NULL_TXID && i.prevVout === 0xffffffff;
}

/** Parses one serialized transaction (with or without segwit) from the reader. */
export function readTransaction(r: Reader): Transaction {
  const start = r.pos;
  const version = r.u32();
  let segwit = false;
  // BIP144: marker 0x00 + flag 0x01
  if (r.buf[r.pos] === 0x00 && r.buf[r.pos + 1] === 0x01) {
    segwit = true;
    r.pos += 2;
  }
  const inStart = r.pos;
  const nIn = r.compactSize();
  const inputs: TxIn[] = [];
  for (let i = 0; i < nIn; i++) {
    const prev = r.bytes(32);
    const prevVout = r.u32();
    const scriptSig = r.bytes(r.compactSize());
    const sequence = r.u32();
    inputs.push({ prevTxid: hashToHex(prev), prevVout, scriptSig, sequence, witness: [] });
  }
  const nOut = r.compactSize();
  const outputs: TxOut[] = [];
  for (let i = 0; i < nOut; i++) {
    const value = r.u64();
    const scriptPubKey = r.bytes(r.compactSize());
    outputs.push({ value, scriptPubKey });
  }
  const ioEnd = r.pos;
  if (segwit) {
    for (const input of inputs) {
      const n = r.compactSize();
      for (let j = 0; j < n; j++) input.witness.push(r.bytes(r.compactSize()));
    }
  }
  const locktime = r.u32();
  const end = r.pos;

  // txid = sha256d of the legacy serialization (version | ins | outs | locktime)
  let legacy: Uint8Array;
  if (segwit) {
    const parts = [r.buf.subarray(start, start + 4), r.buf.subarray(inStart, ioEnd), r.buf.subarray(end - 4, end)];
    legacy = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) {
      legacy.set(p, o);
      o += p.length;
    }
  } else {
    legacy = r.buf.subarray(start, end);
  }
  return { txid: hashToHex(sha256d(legacy)), version, inputs, outputs, locktime };
}

export function parseTransaction(raw: Uint8Array): Transaction {
  const r = new Reader(raw);
  const tx = readTransaction(r);
  if (r.remaining !== 0) throw new Error("trailing bytes after transaction");
  return tx;
}

export function parseBlockHeader(raw: Uint8Array): BlockHeader {
  if (raw.length < 80) throw new Error("block header too short");
  const h = raw.subarray(0, 80);
  const r = new Reader(h);
  const version = r.u32();
  const prevHash = hashToHex(r.bytes(32));
  const merkleRoot = hashToHex(r.bytes(32));
  const time = r.u32();
  const bits = r.u32();
  const nonce = r.u32();
  return { hash: hashToHex(sha256d(h)), version, prevHash, merkleRoot, time, bits, nonce };
}

export function parseBlock(raw: Uint8Array): Block {
  const header = parseBlockHeader(raw);
  const r = new Reader(raw);
  r.pos = 80;
  const n = r.compactSize();
  const transactions: Transaction[] = [];
  for (let i = 0; i < n; i++) transactions.push(readTransaction(r));
  if (r.remaining !== 0) throw new Error("trailing bytes after block");
  return { header, transactions };
}
