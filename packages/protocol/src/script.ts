export const OP_RETURN = 0x6a;
export const OP_13 = 0x5d;
export const OP_PUSHDATA1 = 0x4c;
export const OP_PUSHDATA2 = 0x4d;
export const OP_PUSHDATA4 = 0x4e;

export type Instruction = { kind: "push"; data: Uint8Array } | { kind: "op"; op: number };

/**
 * Iterates script instructions with the same semantics as rust-bitcoin's
 * `Script::instructions()` (non-minimal pushes allowed). OP_0 is an empty push;
 * OP_1..OP_16 and OP_1NEGATE are opcodes, not pushes. Yields `{error}` and
 * stops on a truncated push.
 */
export function* instructions(script: Uint8Array): Generator<Instruction | { kind: "error" }> {
  let i = 0;
  while (i < script.length) {
    const op = script[i]!;
    i++;
    let len: number | null = null;
    if (op <= 0x4b) len = op;
    else if (op === OP_PUSHDATA1) {
      if (i + 1 > script.length) return yield { kind: "error" };
      len = script[i]!;
      i += 1;
    } else if (op === OP_PUSHDATA2) {
      if (i + 2 > script.length) return yield { kind: "error" };
      len = script[i]! | (script[i + 1]! << 8);
      i += 2;
    } else if (op === OP_PUSHDATA4) {
      if (i + 4 > script.length) return yield { kind: "error" };
      len = (script[i]! | (script[i + 1]! << 8) | (script[i + 2]! << 16)) + script[i + 3]! * 0x1000000;
      i += 4;
    }
    if (len === null) {
      yield { kind: "op", op };
      continue;
    }
    if (i + len > script.length) return yield { kind: "error" };
    yield { kind: "push", data: script.subarray(i, i + len) };
    i += len;
  }
}

export function isOpReturn(script: Uint8Array): boolean {
  return script.length > 0 && script[0] === OP_RETURN;
}

/** OP_1 <32-byte program> */
export function isP2tr(script: Uint8Array): boolean {
  return script.length === 34 && script[0] === 0x51 && script[1] === 0x20;
}

const TAPROOT_ANNEX_PREFIX = 0x50;

/**
 * Tapscript from a witness stack, as rust-bitcoin's `Witness::tapscript()`:
 * the second-to-last element, or third-to-last when an annex is present.
 * This does not prove the spent output was taproot; callers check the prevout.
 */
export function witnessTapscript(witness: Uint8Array[]): Uint8Array | null {
  const n = witness.length;
  if (n === 0) return null;
  const last = witness[n - 1]!;
  if (n >= 3 && last[0] === TAPROOT_ANNEX_PREFIX) return witness[n - 3]!;
  if (n >= 2) return witness[n - 2]!;
  return null;
}
