import { encodeAbiParameters, keccak256, concat, type Address, type Hex } from "viem";
import type { RankedHolder } from "./ranking.js";

/**
 * A round's allocations. The keeper commits on-chain to each holder's weight (their loyal balance: the lowest balance
 * held during the window) as a Merkle root, before the round settles. Per-holder amounts are never published on
 * Robinhood Chain; each holder's share is `round ETH * weight / totalWeight`, all of which a holder can check from
 * their own leaf. The salt stops anyone from confirming a guessed weight against the root.
 */
export interface WeightLeaf {
  holder: Address;
  weight: bigint;
  salt: Hex;
}

export function weightLeaves(ranked: readonly RankedHolder[], randomSalt: () => Hex): WeightLeaf[] {
  return ranked.map((h) => ({ holder: h.address, weight: h.loyalBalance, salt: randomSalt() }));
}

export function totalWeight(leaves: readonly WeightLeaf[]): bigint {
  return leaves.reduce((s, l) => s + l.weight, 0n);
}

export function allocationLeaf(pot: Address, round: bigint, total: bigint, l: WeightLeaf): Hex {
  return keccak256(
    encodeAbiParameters(
      [{ type: "address" }, { type: "uint256" }, { type: "address" }, { type: "uint256" }, { type: "uint256" }, { type: "bytes32" }],
      [pot, round, l.holder, l.weight, total, l.salt],
    ),
  );
}

/** Splits the ETH a round actually settled, pro-rata to weight; the last holder takes the rounding remainder. */
export function splitPot(leaves: readonly WeightLeaf[], potWei: bigint): bigint[] {
  const total = totalWeight(leaves);
  if (total === 0n) return leaves.map(() => 0n);
  let given = 0n;
  return leaves.map((l, i) => {
    const part = i === leaves.length - 1 ? potWei - given : (potWei * l.weight) / total;
    given += part;
    return part;
  });
}

export function paymentLeaf(holder: Address, zat: bigint, txid: string, salt: Hex): Hex {
  return keccak256(
    encodeAbiParameters([{ type: "address" }, { type: "uint256" }, { type: "string" }, { type: "bytes32" }], [holder, zat, txid, salt]),
  );
}

const hashPair = (a: Hex, b: Hex): Hex => (a.toLowerCase() < b.toLowerCase() ? keccak256(concat([a, b])) : keccak256(concat([b, a])));

/** Sorted-pair Merkle tree (OpenZeppelin MerkleProof compatible). */
export function merkleRoot(leaves: readonly Hex[]): Hex {
  if (leaves.length === 0) throw new Error("no leaves");
  let level = [...leaves];
  while (level.length > 1) {
    const next: Hex[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(i + 1 < level.length ? hashPair(level[i]!, level[i + 1]!) : level[i]!);
    level = next;
  }
  return level[0]!;
}

export function merkleProof(leaves: readonly Hex[], index: number): Hex[] {
  const proof: Hex[] = [];
  let level = [...leaves];
  let i = index;
  while (level.length > 1) {
    const sibling = i % 2 === 0 ? i + 1 : i - 1;
    if (sibling < level.length) proof.push(level[sibling]!);
    const next: Hex[] = [];
    for (let j = 0; j < level.length; j += 2) next.push(j + 1 < level.length ? hashPair(level[j]!, level[j + 1]!) : level[j]!);
    level = next;
    i = Math.floor(i / 2);
  }
  return proof;
}

export function verifyProof(leaf: Hex, proof: readonly Hex[], root: Hex): boolean {
  return proof.reduce((h, p) => hashPair(h, p), leaf).toLowerCase() === root.toLowerCase();
}

/** ETH (wei) to ZEC (zatoshi) at `zecPerEth` expressed as zatoshi per 1 ETH. */
export function weiToZat(wei: bigint, zatPerEth: bigint): bigint {
  return (wei * zatPerEth) / 10n ** 18n;
}
