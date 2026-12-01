import { secp256k1 } from "@noble/curves/secp256k1.js";
import { bytesToBigInt, bytesToHex, getAddress, hexToBytes, keccak256, numberToHex, type Address, type Hex } from "viem";
import { publicKeyToAddress } from "viem/accounts";
import { CURVE_ORDER, assertValidPrivateKey, randomPrivateKey, type ViewingKeys } from "./keys";
import type { MetaAddress } from "./meta-address";

/*
 * ERC-5564 scheme 1 — secp256k1 with view tags.
 *
 *   sender:    r ←$, R = r·G, s = keccak256(compress(r·V)), viewTag = s[0]
 *              P = S + s·G, stealthAddress = address(P)
 *   recipient: s = keccak256(compress(v·R)); reject unless s[0] = viewTag; check address(S + s·G)
 *   spend:     p = (spendingPrivateKey + s) mod n
 *
 * Matches @scopelift/stealth-address-sdk (cross-tested in test/scheme1.test.ts).
 */

const Point = secp256k1.Point;

function hashedSharedSecret(privateKey: Hex, publicKey: Hex): Uint8Array {
  const shared = secp256k1.getSharedSecret(hexToBytes(privateKey), hexToBytes(publicKey), true);
  return hexToBytes(keccak256(shared));
}

function secretScalar(h: Uint8Array): bigint {
  const k = bytesToBigInt(h) % CURVE_ORDER;
  if (k === 0n) throw new Error("Degenerate shared secret");
  return k;
}

function stealthAddressFrom(spendingPublicKey: Hex, h: Uint8Array): Address {
  const P = Point.fromBytes(hexToBytes(spendingPublicKey)).add(Point.BASE.multiply(secretScalar(h)));
  return publicKeyToAddress(bytesToHex(P.toBytes(false)));
}

export interface GeneratedStealthAddress {
  stealthAddress: Address;
  /** 33-byte compressed R, published in the announcement. */
  ephemeralPublicKey: Hex;
  viewTag: number;
  /**
   * keccak256 of the ECDH shared secret. Known only to sender and recipient. SHADE uses it to
   * derive private invoice tags; it must never be published or logged.
   */
  sharedSecretHash: Hex;
}

export function generateStealthAddress(meta: MetaAddress, ephemeralPrivateKey: Hex = randomPrivateKey()): GeneratedStealthAddress {
  assertValidPrivateKey(ephemeralPrivateKey, "ephemeral key");
  const R = secp256k1.getPublicKey(hexToBytes(ephemeralPrivateKey), true);
  const h = hashedSharedSecret(ephemeralPrivateKey, meta.viewingPublicKey);
  return {
    stealthAddress: stealthAddressFrom(meta.spendingPublicKey, h),
    ephemeralPublicKey: bytesToHex(R),
    viewTag: h[0]!,
    sharedSecretHash: bytesToHex(h),
  };
}

export interface AnnouncementCandidate {
  stealthAddress: Address;
  ephemeralPublicKey: Hex;
  /** First metadata byte; omit to skip the fast path. */
  viewTag?: number;
}

/**
 * Returns the shared-secret hash when the announcement belongs to these keys, otherwise null.
 * Never throws on malformed (possibly hostile) announcement data.
 */
export function matchAnnouncement(candidate: AnnouncementCandidate, keys: ViewingKeys): Hex | null {
  let h: Uint8Array;
  try {
    if (hexToBytes(candidate.ephemeralPublicKey).length !== 33) return null;
    h = hashedSharedSecret(keys.viewingPrivateKey, candidate.ephemeralPublicKey);
  } catch {
    return null;
  }
  if (candidate.viewTag !== undefined && h[0] !== candidate.viewTag) return null;
  try {
    return getAddress(stealthAddressFrom(keys.spendingPublicKey, h)) === getAddress(candidate.stealthAddress) ? bytesToHex(h) : null;
  } catch {
    return null;
  }
}

export function checkStealthAddress(candidate: AnnouncementCandidate, keys: ViewingKeys): boolean {
  return matchAnnouncement(candidate, keys) !== null;
}

/** Private key controlling a stealth address: (spendingPrivateKey + s) mod n. */
export function computeStealthPrivateKey(args: { ephemeralPublicKey: Hex; viewingPrivateKey: Hex; spendingPrivateKey: Hex }): Hex {
  assertValidPrivateKey(args.spendingPrivateKey, "spending key");
  assertValidPrivateKey(args.viewingPrivateKey, "viewing key");
  const h = hashedSharedSecret(args.viewingPrivateKey, args.ephemeralPublicKey);
  const p = (BigInt(args.spendingPrivateKey) + secretScalar(h)) % CURVE_ORDER;
  if (p === 0n) throw new Error("Degenerate stealth key");
  return numberToHex(p, { size: 32 });
}
