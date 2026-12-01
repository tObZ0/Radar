"use client";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { VaultData } from "./vault";

/**
 * The launch identity is a secp256k1 key that only signs EIP-712 messages. It never sends a
 * transaction and never needs gas, so it has no on-chain funding trail. Reusing it across launches
 * gives a persistent pseudonymous track record; rotating it gives unlinkable launches.
 */
export function identityAccount(v: VaultData | null) {
  return v?.identityKey ? privateKeyToAccount(v.identityKey) : null;
}

export function newIdentityKey() {
  return generatePrivateKey();
}

export function newPayout() {
  const pk = generatePrivateKey();
  return { privateKey: pk, address: privateKeyToAccount(pk).address };
}
