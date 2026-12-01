import { Group, generateProof, type SemaphoreProof } from "@semaphore-protocol/core";
import { hashTypedData, type Address, type Hex } from "viem";
import type { Note } from "./notes.js";
import { noteIdentity } from "./notes.js";

export const PROOF_DEPTH = 20;

export interface LaunchConfig {
  name: string;
  symbol: string;
  totalSupply: bigint;
  devAllocationBps: number;
  bondAmount: bigint;
  lockDuration: bigint;
  payout: Address;
}

export interface Authorization {
  identity: Address;
  identityNonce: bigint;
  pool: Address;
  relayer: Address;
  relayerFee: bigint;
  deadline: bigint;
}

export interface SpendProof {
  merkleTreeRoot: bigint;
  nullifier: bigint;
  points: readonly [bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint];
}

export const LAUNCH_TYPES = {
  Launch: [
    { name: "name", type: "string" },
    { name: "symbol", type: "string" },
    { name: "totalSupply", type: "uint256" },
    { name: "devAllocationBps", type: "uint16" },
    { name: "bondAmount", type: "uint256" },
    { name: "lockDuration", type: "uint64" },
    { name: "payout", type: "address" },
    { name: "identity", type: "address" },
    { name: "identityNonce", type: "uint256" },
    { name: "pool", type: "address" },
    { name: "relayer", type: "address" },
    { name: "relayerFee", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

export const EARLY_EXIT_TYPES = {
  EarlyExit: [
    { name: "launchId", type: "uint256" },
    { name: "identityNonce", type: "uint256" },
    { name: "relayer", type: "address" },
    { name: "relayerFee", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

export function launchpadDomain(chainId: number, launchpad: Address) {
  return { name: "NocturneLaunchpad", version: "1", chainId, verifyingContract: launchpad } as const;
}

export function launchTypedData(chainId: number, launchpad: Address, c: LaunchConfig, a: Authorization) {
  return {
    domain: launchpadDomain(chainId, launchpad),
    types: LAUNCH_TYPES,
    primaryType: "Launch" as const,
    message: { ...c, ...a },
  };
}

export function launchDigest(chainId: number, launchpad: Address, c: LaunchConfig, a: Authorization): Hex {
  return hashTypedData(launchTypedData(chainId, launchpad, c, a));
}

export function earlyExitTypedData(
  chainId: number,
  launchpad: Address,
  m: { launchId: bigint; identityNonce: bigint; relayer: Address; relayerFee: bigint; deadline: bigint },
) {
  return {
    domain: launchpadDomain(chainId, launchpad),
    types: EARLY_EXIT_TYPES,
    primaryType: "EarlyExit" as const,
    message: m,
  };
}

/** The pool's Semaphore scope is its own address, so nullifiers are unique per pool. */
export function poolScope(pool: Address): bigint {
  return BigInt(pool);
}

export interface Artifacts {
  wasm: string;
  zkey: string;
}

/**
 * Builds the Semaphore proof that spends `note` for exactly this launch. `leaves` are all commitments
 * in the pool in insertion order (from Deposit events). The proof's `message` is the EIP-712 digest,
 * so changing any launch parameter, the relayer or its fee invalidates the proof.
 */
export async function proveLaunch(
  note: Note,
  leaves: readonly bigint[],
  digest: Hex,
  artifacts?: Artifacts,
): Promise<{ proof: SpendProof; raw: SemaphoreProof }> {
  const identity = noteIdentity(note);
  const group = new Group([...leaves]);
  if (group.indexOf(identity.commitment) === -1) throw new Error("Note commitment is not in the pool yet");
  const raw = await generateProof(identity, group, BigInt(digest), poolScope(note.pool), PROOF_DEPTH, artifacts);
  return { proof: toSpendProof(raw), raw };
}

export function toSpendProof(raw: SemaphoreProof): SpendProof {
  const p = raw.points.map((x) => BigInt(x));
  if (p.length !== 8) throw new Error("bad proof points");
  return {
    merkleTreeRoot: BigInt(raw.merkleTreeRoot),
    nullifier: BigInt(raw.nullifier),
    points: p as unknown as SpendProof["points"],
  };
}
