import { secp256k1 } from "@noble/curves/secp256k1.js";
import { bytesToHex, concat, hexToBytes, keccak256, type Hex } from "viem";
import type { StealthKeys } from "./keys";

export interface MetaAddress {
  spendingPublicKey: Hex;
  viewingPublicKey: Hex;
}

/** Chain short name used in `st:<chain>:` URIs (ERC-5564 recommends EIP-3770 short names). */
export const DEFAULT_CHAIN_SHORT_NAME = "elysium";

function normalizePoint(bytes: Uint8Array, label: string): Hex {
  try {
    // fromBytes rejects anything that is not a valid point on secp256k1.
    return bytesToHex(secp256k1.Point.fromBytes(bytes).toBytes(true));
  } catch {
    throw new Error(`Invalid ${label}: not a point on secp256k1`);
  }
}

export function metaAddressOf(keys: Pick<StealthKeys, "spendingPublicKey" | "viewingPublicKey">): MetaAddress {
  return { spendingPublicKey: keys.spendingPublicKey, viewingPublicKey: keys.viewingPublicKey };
}

/** 66-byte stealth meta-address: compressed spending key || compressed viewing key. */
export function encodeMetaAddress(meta: MetaAddress): Hex {
  return concat([meta.spendingPublicKey, meta.viewingPublicKey]);
}

export function formatMetaAddressURI(meta: MetaAddress, chain = DEFAULT_CHAIN_SHORT_NAME): string {
  return `st:${chain}:${encodeMetaAddress(meta)}`;
}

/**
 * Parse `st:<chain>:0x…`, or a bare `0x…` meta-address. Accepts the 66-byte form and the
 * 33-byte single-key form (same key used for spending and viewing). Every key is validated
 * as a curve point and returned compressed.
 */
export function parseMetaAddress(input: string): MetaAddress & { chain?: string } {
  const trimmed = input.trim();
  let chain: string | undefined;
  let hex = trimmed;
  if (/^st:/i.test(trimmed)) {
    const parts = trimmed.split(":");
    if (parts.length !== 3 || !parts[1] || !/^[a-z0-9-]+$/i.test(parts[1])) throw new Error("Invalid stealth meta-address URI");
    chain = parts[1].toLowerCase();
    hex = parts[2]!;
  }
  if (!/^0x[0-9a-fA-F]*$/.test(hex)) throw new Error("Stealth meta-address must be hex");
  const bytes = hexToBytes(hex as Hex);
  if (bytes.length === 66) {
    return {
      chain,
      spendingPublicKey: normalizePoint(bytes.subarray(0, 33), "spending public key"),
      viewingPublicKey: normalizePoint(bytes.subarray(33), "viewing public key"),
    };
  }
  if (bytes.length === 33) {
    const key = normalizePoint(bytes, "public key");
    return { chain, spendingPublicKey: key, viewingPublicKey: key };
  }
  throw new Error(`Stealth meta-address must be 33 or 66 bytes, got ${bytes.length}`);
}

export function isMetaAddress(input: string): boolean {
  try {
    parseMetaAddress(input);
    return true;
  } catch {
    return false;
  }
}

/** Short, human-comparable fingerprint of an identity, e.g. "7F3A·09C1·E2B4". */
export function metaAddressFingerprint(meta: MetaAddress): string {
  const h = keccak256(encodeMetaAddress(meta)).slice(2, 14).toUpperCase();
  return `${h.slice(0, 4)}·${h.slice(4, 8)}·${h.slice(8, 12)}`;
}
