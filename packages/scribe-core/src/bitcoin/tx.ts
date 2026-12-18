import { Reader, hexToBytes, reverseHex, sha256d, varintSize } from "./bytes";
import { scriptToAddress, type Network, type ScriptType } from "./address";

export type TxInput = {
  prevTxid: string;
  prevVout: number;
  scriptSig: Uint8Array;
  sequence: number;
  witness: Uint8Array[];
};

export type TxOutput = {
  value: bigint; // satoshis
  script: Uint8Array;
  type: ScriptType;
  address: string | null;
};

export type Tx = {
  txid: string;
  version: number;
  inputs: TxInput[];
  outputs: TxOutput[];
  locktime: number;
  size: number;
  weight: number;
  vsize: number;
  isCoinbase: boolean;
};

export type BlockHeader = {
  hash: string;
  version: number;
  prevHash: string;
  merkleRoot: string;
  time: number;
  bits: number;
  nonce: number;
};

export type Block = { header: BlockHeader; txs: Tx[]; size: number; weight: number };

const COINBASE_PREV = "0".repeat(64);

/** Parse one transaction at the reader's position (handles segwit serialization). */
export function readTx(r: Reader, network: Network = "mainnet"): Tx {
  const start = r.pos;
  const version = r.i32();
  let segwit = false;
  if (r.buf[r.pos] === 0x00 && r.buf[r.pos + 1] !== 0x00) {
    const flag = r.buf[r.pos + 1];
    if (flag !== 0x01) throw new Error("unknown segwit flag");
    segwit = true;
    r.pos += 2;
  }
  const bodyStart = r.pos;
  const nIn = r.varint();
  const inputs: TxInput[] = [];
  for (let i = 0; i < nIn; i++) {
    const prev = r.bytes(32);
    const prevVout = r.u32();
    const scriptSig = r.varbytes();
    const sequence = r.u32();
    inputs.push({ prevTxid: reverseHex(prev), prevVout, scriptSig, sequence, witness: [] });
  }
  const nOut = r.varint();
  const outputs: TxOutput[] = [];
  for (let i = 0; i < nOut; i++) {
    const value = r.u64();
    const script = r.varbytes();
    const { type, address } = scriptToAddress(script, network);
    outputs.push({ value, script, type, address });
  }
  const bodyEnd = r.pos;
  if (segwit) {
    for (const input of inputs) {
      const n = r.varint();
      for (let j = 0; j < n; j++) input.witness.push(r.varbytes());
    }
  }
  const witnessEnd = r.pos;
  const locktime = r.u32();
  const end = r.pos;

  // txid = sha256d(version || inputs || outputs || locktime) — the non-witness serialization
  const stripped = new Uint8Array(4 + (bodyEnd - bodyStart) + 4);
  stripped.set(r.buf.subarray(start, start + 4), 0);
  stripped.set(r.buf.subarray(bodyStart, bodyEnd), 4);
  stripped.set(r.buf.subarray(witnessEnd, end), 4 + (bodyEnd - bodyStart));
  const txid = reverseHex(sha256d(stripped));

  const size = end - start;
  const baseSize = stripped.length;
  const weight = baseSize * 3 + size;
  const isCoinbase = inputs.length === 1 && inputs[0]!.prevTxid === COINBASE_PREV && inputs[0]!.prevVout === 0xffffffff;
  return { txid, version, inputs, outputs, locktime, size, weight, vsize: Math.ceil(weight / 4), isCoinbase };
}

export function parseTx(hex: string, network: Network = "mainnet"): Tx {
  const r = new Reader(hexToBytes(hex));
  const tx = readTx(r, network);
  if (r.remaining !== 0) throw new Error("trailing bytes after transaction");
  return tx;
}

export function parseHeader(raw: Uint8Array): BlockHeader {
  if (raw.length < 80) throw new Error("block header too short");
  const r = new Reader(raw.subarray(0, 80));
  const version = r.i32();
  const prevHash = reverseHex(r.bytes(32));
  const merkleRoot = reverseHex(r.bytes(32));
  const time = r.u32();
  const bits = r.u32();
  const nonce = r.u32();
  return { hash: reverseHex(sha256d(raw.subarray(0, 80))), version, prevHash, merkleRoot, time, bits, nonce };
}

/** Parse a full serialized block and verify its merkle root. */
export function parseBlock(raw: Uint8Array, network: Network = "mainnet"): Block {
  const header = parseHeader(raw);
  const r = new Reader(raw);
  r.pos = 80;
  const n = r.varint();
  const txs: Tx[] = [];
  let weight = 80 * 4 + varintSize(n) * 4;
  for (let i = 0; i < n; i++) {
    const tx = readTx(r, network);
    weight += tx.weight;
    txs.push(tx);
  }
  if (r.remaining !== 0) throw new Error("trailing bytes after block");
  const root = merkleRoot(txs.map((t) => t.txid));
  if (root !== header.merkleRoot) throw new Error(`merkle root mismatch for block ${header.hash}`);
  return { header, txs, size: raw.length, weight };
}

export function merkleRoot(txids: string[]): string {
  if (txids.length === 0) return COINBASE_PREV;
  let level = txids.map((t) => hexToBytes(t).reverse());
  while (level.length > 1) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const a = level[i]!;
      const b = level[i + 1] ?? a;
      const cat = new Uint8Array(64);
      cat.set(a, 0);
      cat.set(b, 32);
      next.push(sha256d(cat));
    }
    level = next;
  }
  return reverseHex(level[0]!);
}

/** Difficulty implied by compact `bits` (relative to the genesis target). */
export function bitsToDifficulty(bits: number): number {
  const exp = bits >>> 24;
  const mant = bits & 0xffffff;
  const target = BigInt(mant) * 2n ** BigInt(8 * (exp - 3));
  const max = 0xffffn * 2n ** BigInt(8 * (0x1d - 3));
  // keep precision: scale before dividing
  return Number((max * 10n ** 8n) / target) / 1e8;
}

export const SATS_PER_BTC = 100_000_000n;
export const satsToBtc = (s: bigint | number) => Number(s) / 1e8;
