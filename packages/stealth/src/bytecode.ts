import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, type Hex } from "viem";

/**
 * Fingerprint of EVM runtime bytecode that is stable across chains.
 *
 * The ERC-6538 registry stores its deployment chain id and EIP-712 domain separator as
 * immutables, which the compiler inlines as PUSH32 immediates. We walk the code opcode by
 * opcode (so data inside other PUSHn immediates is never misread as an opcode), zero every
 * PUSH32 immediate, and sha256 the result.
 */
export function bytecodeFingerprint(code: Hex): Hex {
  const bytes = hexToBytes(code);
  const out = new Uint8Array(bytes);
  for (let i = 0; i < out.length; i++) {
    const op = out[i]!;
    if (op >= 0x60 && op <= 0x7f) {
      const n = op - 0x5f;
      if (op === 0x7f) out.fill(0, i + 1, Math.min(out.length, i + 1 + n));
      i += n;
    }
  }
  return bytesToHex(sha256(out));
}

/** Fingerprints of the canonical runtime code, computed from Elysium mainnet deployments. */
export const CANONICAL_FINGERPRINTS = {
  announcer: "0xa0fdc774599c4a211395a8e51c376268a8c13c46e7cb81c5269d5c29269d6196" as Hex,
  registry: "0x81c5a18fbb0ad226f880d8259e0bfec87fedb63895165cdb70a004d77f3c1def" as Hex,
};

export type ContractCheck =
  | { status: "verified" }
  | { status: "missing" }
  | { status: "mismatch"; fingerprint: Hex };

export function checkRuntimeCode(code: Hex | undefined, expected: Hex): ContractCheck {
  if (!code || code === "0x") return { status: "missing" };
  const fingerprint = bytecodeFingerprint(code);
  return fingerprint === expected ? { status: "verified" } : { status: "mismatch", fingerprint };
}
