import { encodeVarint, hexToBytes, parseBlock, sha256d, hashToHex, type Prevout } from "@rune/protocol";
import type { BlockSource } from "@rune/providers";

const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return [...b]; };
const u64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return [...b]; };
const cs = (n: number) => (n < 0xfd ? [n] : [0xfd, n & 0xff, n >> 8]);
const rev = (hex: string) => [...hexToBytes(hex)].reverse();

export interface TxSpec { inputs: string[]; outputs: Uint8Array[]; coinbase?: boolean; nonce?: number }

export function serializeTx(t: TxSpec): number[] {
  const out: number[] = [...u32(2)];
  const ins = t.coinbase ? [{ txid: "0".repeat(64), vout: 0xffffffff }] : t.inputs.map((o) => ({ txid: o.split(":")[0]!, vout: +o.split(":")[1]! }));
  out.push(...cs(ins.length));
  for (const i of ins) {
    const script = t.coinbase ? [4, ...u32(t.nonce ?? 0)] : [];
    out.push(...rev(i.txid), ...u32(i.vout), ...cs(script.length), ...script, ...u32(0xffffffff));
  }
  out.push(...cs(t.outputs.length));
  for (const o of t.outputs) out.push(...u64(546n), ...cs(o.length), ...o);
  out.push(...u32(t.nonce ?? 0));
  return out;
}

export function txid(t: TxSpec): string {
  return hashToHex(sha256d(Uint8Array.from(serializeTx(t))));
}

export function serializeBlock(prevHash: string, time: number, txs: TxSpec[]): Uint8Array {
  const header = [...u32(1), ...rev(prevHash), ...new Array(32).fill(0), ...u32(time), ...u32(0), ...u32(time)];
  const body = [...cs(txs.length), ...txs.flatMap(serializeTx)];
  return Uint8Array.from([...header, ...body]);
}

export const P2WPKH = (n: number) => hexToBytes("0014" + n.toString(16).padStart(40, "0"));
export function runestone(ints: bigint[]): Uint8Array {
  const payload = ints.flatMap((n) => [...encodeVarint(n)]);
  return Uint8Array.from([0x6a, 0x5d, payload.length, ...payload]);
}

/** Mutable in-memory chain for indexer tests (reorgs by replacing blocks). */
export class FakeChain implements BlockSource {
  readonly name = "fake";
  blocks: { hash: string; raw: Uint8Array }[] = []; // index = height - base
  constructor(readonly base: number, public prevouts = new Map<string, Prevout>()) {}
  push(txs: TxSpec[], salt = 0) {
    const h = this.base + this.blocks.length;
    const prev = this.blocks.at(-1)?.hash ?? "00".repeat(32);
    const raw = serializeBlock(prev, 1_800_000_000 + h * 600 + salt, [{ inputs: [], outputs: [P2WPKH(9999)], coinbase: true, nonce: h * 1000 + salt }, ...txs]);
    const hash = parseBlock(raw).header.hash;
    this.blocks.push({ hash, raw });
    return hash;
  }
  truncate(height: number) { this.blocks.length = height - this.base; }
  async tipHeight() { return this.base + this.blocks.length - 1; }
  async blockHash(h: number) { const b = this.blocks[h - this.base]; if (!b) throw new Error("no block " + h); return b.hash; }
  async rawBlock(hash: string) { const b = this.blocks.find((x) => x.hash === hash); if (!b) throw new Error("no block " + hash); return b.raw; }
  async prevout(t: string, v: number) { const p = this.prevouts.get(`${t}:${v}`); if (!p) throw new Error("no prevout"); return p; }
}

export async function resetDb(db: import("@rune/db").PrismaClient) {
  const tables = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
}
