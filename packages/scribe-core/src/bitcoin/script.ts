/** Minimal script tokenizer: data pushes and opcodes. */
export type Instruction = { op: number; data?: Uint8Array };

export const OP_0 = 0x00;
export const OP_PUSHDATA1 = 0x4c;
export const OP_PUSHDATA2 = 0x4d;
export const OP_PUSHDATA4 = 0x4e;
export const OP_1NEGATE = 0x4f;
export const OP_1 = 0x51;
export const OP_16 = 0x60;
export const OP_IF = 0x63;
export const OP_ENDIF = 0x68;
export const OP_RETURN = 0x6a;
export const OP_13 = 0x5d;

/**
 * Tokenize a script. Returns `null` for a malformed script (truncated push).
 * Push opcodes (including OP_0) carry `data`.
 */
export function parseScript(script: Uint8Array): Instruction[] | null {
  const out: Instruction[] = [];
  let i = 0;
  while (i < script.length) {
    const op = script[i++]!;
    let len = -1;
    if (op === OP_0) len = 0;
    else if (op >= 0x01 && op <= 0x4b) len = op;
    else if (op === OP_PUSHDATA1) {
      if (i + 1 > script.length) return null;
      len = script[i]!;
      i += 1;
    } else if (op === OP_PUSHDATA2) {
      if (i + 2 > script.length) return null;
      len = script[i]! | (script[i + 1]! << 8);
      i += 2;
    } else if (op === OP_PUSHDATA4) {
      if (i + 4 > script.length) return null;
      len = (script[i]! | (script[i + 1]! << 8) | (script[i + 2]! << 16) | (script[i + 3]! << 24)) >>> 0;
      i += 4;
    }
    if (len >= 0) {
      if (i + len > script.length) return null;
      out.push({ op, data: script.subarray(i, i + len) });
      i += len;
    } else out.push({ op });
  }
  return out;
}
