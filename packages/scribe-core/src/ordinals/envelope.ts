/**
 * Ordinals inscription envelopes (https://docs.ordinals.com/inscriptions.html).
 *
 *   OP_FALSE OP_IF "ord" <tag> <value> … OP_0 <body chunks…> OP_ENDIF
 *
 * Envelopes live in taproot script-path tapscripts. Inscription IDs are `<reveal txid>i<index>`
 * where index counts envelopes across all inputs in order.
 */
import type { Tx } from "../bitcoin/tx";
import { bytesToHex, reverseHex } from "../bitcoin/bytes";
import { OP_0, OP_1, OP_16, OP_1NEGATE, OP_ENDIF, OP_IF, parseScript, type Instruction } from "../bitcoin/script";

const PROTOCOL_ID = "ord";

export enum InscriptionTag {
  ContentType = 1,
  Pointer = 2,
  Parent = 3,
  Metadata = 5,
  Metaprotocol = 7,
  ContentEncoding = 9,
  Delegate = 11,
  Rune = 13,
  Note = 15,
}

export type Envelope = {
  id: string;
  input: number;
  offset: number; // envelope index within the input
  contentType: string | null;
  contentEncoding: string | null;
  metaprotocol: string | null;
  pointer: bigint | null;
  parents: string[];
  delegate: string | null;
  runeCommitment: string | null; // hex
  body: Uint8Array | null;
  hasMetadata: boolean;
  duplicateField: boolean;
  unrecognizedEvenField: boolean;
  incompleteField: boolean;
  /** "cursed"-style anomalies we can see locally (the full curse rules need the index). */
  pushnum: boolean;
  stutter: boolean;
};

const utf8 = new TextDecoder("utf-8", { fatal: false });

/** Tapscript of a script-path spend: second-to-last witness element (after removing an annex). */
export function tapscript(witness: Uint8Array[]): Uint8Array | null {
  let w = witness;
  if (w.length >= 2 && w[w.length - 1]![0] === 0x50) w = w.slice(0, -1); // annex
  if (w.length < 2) return null;
  return w[w.length - 2]!;
}

/** Map pushnum opcodes to their pushed bytes, as ord does. */
function pushBytes(i: Instruction): { data: Uint8Array; pushnum: boolean } | null {
  if (i.data) return { data: i.data, pushnum: false };
  if (i.op >= OP_1 && i.op <= OP_16) return { data: Uint8Array.of(i.op - OP_1 + 1), pushnum: true };
  if (i.op === OP_1NEGATE) return { data: Uint8Array.of(0x81), pushnum: true };
  return null;
}

/** Decode an inscription id from its on-chain field encoding (txid LE + optional LE index). */
export function decodeInscriptionId(b: Uint8Array): string | null {
  if (b.length < 32 || b.length > 36) return null;
  const txid = reverseHex(b.subarray(0, 32));
  let index = 0;
  const rest = b.subarray(32);
  for (let i = rest.length - 1; i >= 0; i--) index = index * 256 + rest[i]!;
  return `${txid}i${index}`;
}

function leUint(b: Uint8Array): bigint {
  let v = 0n;
  for (let i = b.length - 1; i >= 0; i--) v = (v << 8n) | BigInt(b[i]!);
  return v;
}

export function parseEnvelopes(tx: Tx): Envelope[] {
  const found: Envelope[] = [];
  tx.inputs.forEach((input, inputIndex) => {
    const script = tapscript(input.witness);
    if (!script) return;
    const ins = parseScript(script);
    if (!ins) return;
    let offset = 0;
    for (let i = 0; i + 2 < ins.length; i++) {
      // OP_FALSE OP_IF "ord"
      if (!(ins[i]!.op === OP_0 && ins[i + 1]!.op === OP_IF)) continue;
      const proto = ins[i + 2]!.data;
      if (!proto || utf8.decode(proto) !== PROTOCOL_ID) continue;
      const stutter = i > 0 && ins[i - 1]!.op === OP_0;
      let j = i + 3;
      const pushes: Uint8Array[] = [];
      let pushnum = false;
      let closed = false;
      while (j < ins.length) {
        const ins_j = ins[j]!;
        if (ins_j.op === OP_ENDIF) {
          closed = true;
          break;
        }
        const p = pushBytes(ins_j);
        if (!p) break; // non-push opcode: invalid envelope
        pushnum ||= p.pushnum;
        pushes.push(p.data);
        j++;
      }
      if (!closed) continue;
      found.push(buildEnvelope(tx.txid, inputIndex, offset, pushes, pushnum, stutter));
      offset++;
      i = j;
    }
  });
  // assign ids in transaction order
  return found.map((e, idx) => ({ ...e, id: `${tx.txid}i${idx}` }));
}

function buildEnvelope(txid: string, input: number, offset: number, pushes: Uint8Array[], pushnum: boolean, stutter: boolean): Envelope {
  const fields = new Map<number, Uint8Array[]>();
  let body: Uint8Array | null = null;
  let incompleteField = false;
  for (let k = 0; k < pushes.length; ) {
    const tag = pushes[k]!;
    if (tag.length === 0) {
      // body: all remaining pushes concatenated
      const chunks = pushes.slice(k + 1);
      const len = chunks.reduce((a, c) => a + c.length, 0);
      body = new Uint8Array(len);
      let o = 0;
      for (const c of chunks) {
        body.set(c, o);
        o += c.length;
      }
      break;
    }
    const value = pushes[k + 1];
    if (value === undefined) {
      incompleteField = true;
      break;
    }
    const key = tag.length === 1 ? tag[0]! : -1;
    if (key >= 0) {
      const list = fields.get(key) ?? [];
      list.push(value);
      fields.set(key, list);
    }
    k += 2;
  }
  const first = (t: InscriptionTag) => fields.get(t)?.[0] ?? null;
  const concat = (t: InscriptionTag) => {
    const list = fields.get(t);
    if (!list) return null;
    return Buffer.concat(list.map((x) => Buffer.from(x)));
  };
  const ct = first(InscriptionTag.ContentType);
  const ce = first(InscriptionTag.ContentEncoding);
  const mp = first(InscriptionTag.Metaprotocol);
  const ptr = first(InscriptionTag.Pointer);
  const del = first(InscriptionTag.Delegate);
  const rune = first(InscriptionTag.Rune);
  const known = new Set<number>([1, 2, 3, 5, 7, 9, 11, 13, 15]);
  let duplicateField = false;
  let unrecognizedEvenField = false;
  for (const [k, v] of fields) {
    if (v.length > 1 && k !== InscriptionTag.Parent && k !== InscriptionTag.Metadata && k !== InscriptionTag.Note) duplicateField = true;
    if (!known.has(k) && k % 2 === 0) unrecognizedEvenField = true;
  }
  return {
    id: `${txid}i?`,
    input,
    offset,
    contentType: ct ? utf8.decode(ct) : null,
    contentEncoding: ce ? utf8.decode(ce) : null,
    metaprotocol: mp ? utf8.decode(mp) : null,
    pointer: ptr && ptr.length <= 8 ? leUint(ptr) : null,
    parents: (fields.get(InscriptionTag.Parent) ?? []).map(decodeInscriptionId).filter((x): x is string => !!x),
    delegate: del ? decodeInscriptionId(del) : null,
    runeCommitment: rune ? bytesToHex(rune) : null,
    body,
    hasMetadata: concat(InscriptionTag.Metadata) !== null,
    duplicateField,
    unrecognizedEvenField,
    incompleteField,
    pushnum,
    stutter,
  };
}

/** Identify BRC-20 style JSON operations in a text body (metaprotocol label only; no balance accounting). */
export function detectTextProtocol(contentType: string | null, body: Uint8Array | null): { protocol: string; op?: string; tick?: string } | null {
  if (!body || body.length > 4096) return null;
  if (contentType && !/^(text\/plain|application\/json)/.test(contentType)) return null;
  const text = utf8.decode(body).trim();
  if (!text.startsWith("{")) return null;
  try {
    const j = JSON.parse(text) as Record<string, unknown>;
    if (typeof j.p === "string") {
      return { protocol: j.p.toLowerCase(), op: typeof j.op === "string" ? j.op.toLowerCase() : undefined, tick: typeof j.tick === "string" ? j.tick : undefined };
    }
  } catch {
    /* not JSON */
  }
  return null;
}
