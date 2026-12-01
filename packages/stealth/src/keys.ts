import { secp256k1 } from "@noble/curves/secp256k1.js";
import { bytesToHex, hexToBytes, isHex, keccak256, type Hex } from "viem";

/**
 * Message the user's wallet signs to derive their SHADE stealth keys.
 * It is fixed forever: changing a single byte changes every user's keys. It is deliberately
 * not bound to a chain id, so one identity works on mainnet, testnet and local chains.
 */
export const KEY_DERIVATION_MESSAGE = [
  "SHADE — stealth identity",
  "",
  "Sign to derive your private SHADE keys for ERC-5564 stealth payments.",
  "",
  "This signature is your key. Only sign it on a SHADE app you trust and never share it.",
  "It does not send a transaction and costs no gas.",
  "",
  "Key version: 1",
].join("\n");

export interface StealthKeys {
  spendingPrivateKey: Hex;
  viewingPrivateKey: Hex;
  /** 33-byte compressed secp256k1 public keys. */
  spendingPublicKey: Hex;
  viewingPublicKey: Hex;
}

/** What a watch-only device needs: enough to find payments, never to spend them. */
export interface ViewingKeys {
  viewingPrivateKey: Hex;
  spendingPublicKey: Hex;
}

export const CURVE_ORDER = secp256k1.Point.Fn.ORDER;

export function assertValidPrivateKey(key: Hex, label = "private key"): void {
  if (!isHex(key) || key.length !== 66 || !secp256k1.utils.isValidSecretKey(hexToBytes(key))) {
    throw new Error(`Invalid ${label}`);
  }
}

export function publicKeyOf(privateKey: Hex): Hex {
  assertValidPrivateKey(privateKey);
  return bytesToHex(secp256k1.getPublicKey(hexToBytes(privateKey), true));
}

export function keysFromPrivateKeys(spendingPrivateKey: Hex, viewingPrivateKey: Hex): StealthKeys {
  assertValidPrivateKey(spendingPrivateKey, "spending key");
  assertValidPrivateKey(viewingPrivateKey, "viewing key");
  return {
    spendingPrivateKey,
    viewingPrivateKey,
    spendingPublicKey: publicKeyOf(spendingPrivateKey),
    viewingPublicKey: publicKeyOf(viewingPrivateKey),
  };
}

/**
 * Derive stealth keys from a 65-byte ECDSA signature over KEY_DERIVATION_MESSAGE:
 *   spendingPrivateKey = keccak256(r), viewingPrivateKey = keccak256(s)
 * This is the construction used by the ScopeLift reference SDK (generateKeysFromSignature).
 * The caller must make sure the wallet signs deterministically (see signaturesMatch).
 */
export function deriveKeysFromSignature(signature: Hex): StealthKeys {
  if (!isHex(signature) || signature.length !== 132) {
    throw new Error("Expected a 65-byte ECDSA signature. Smart-contract wallets cannot derive stealth keys.");
  }
  const r = `0x${signature.slice(2, 66)}` as Hex;
  const s = `0x${signature.slice(66, 130)}` as Hex;
  return keysFromPrivateKeys(keccak256(r), keccak256(s));
}

/**
 * Two signatures of the same message from the same wallet must be byte-identical (RFC 6979).
 * Wallets that randomise nonces would derive different keys each time and lose funds, so
 * SHADE signs twice on first use and refuses to continue unless this returns true.
 */
export function signaturesMatch(a: Hex, b: Hex): boolean {
  return a.length === 132 && a.toLowerCase() === b.toLowerCase();
}

export function randomPrivateKey(): Hex {
  return bytesToHex(secp256k1.utils.randomSecretKey());
}
