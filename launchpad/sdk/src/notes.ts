import { Identity } from "@semaphore-protocol/core";
import { poseidon2 } from "poseidon-lite";
import { encodePacked, keccak256, type Address } from "viem";

/**
 * A note is the secret that controls one deposit in a ShieldedPool. It is a Semaphore v4 identity
 * (Baby Jubjub EdDSA private key). Its commitment Poseidon(publicKey) is public once deposited; the
 * private key never leaves the developer's device. Losing it loses the funds; leaking it lets anyone
 * launch with it.
 */
export interface Note {
  version: 1;
  chainId: number;
  pool: Address;
  denomination: string; // wei, decimal string
  privateKey: string; // base64 Semaphore identity export
  commitment: string; // decimal
}

const PREFIX = "nocturne-note-v1";

export function createNote(chainId: number, pool: Address, denomination: bigint): Note {
  const identity = new Identity();
  return {
    version: 1,
    chainId,
    pool,
    denomination: denomination.toString(),
    privateKey: identity.export(),
    commitment: identity.commitment.toString(),
  };
}

export function noteIdentity(note: Note): Identity {
  const id = Identity.import(note.privateKey);
  if (id.commitment.toString() !== note.commitment) throw new Error("Note is corrupted: commitment mismatch");
  return id;
}

export function encodeNote(note: Note): string {
  return [PREFIX, note.chainId, note.pool, note.denomination, note.privateKey].join(":");
}

export function decodeNote(text: string): Note {
  const parts = text.trim().split(":");
  if (parts.length !== 5 || parts[0] !== PREFIX) throw new Error("Not a valid note");
  const [, chainId, pool, denomination, privateKey] = parts as [string, string, string, string, string];
  const identity = Identity.import(privateKey);
  return {
    version: 1,
    chainId: Number(chainId),
    pool: pool as Address,
    denomination,
    privateKey,
    commitment: identity.commitment.toString(),
  };
}

/**
 * The nullifier a note reveals when spent: Poseidon(scope, secretScalar), exactly as the Semaphore v4
 * circuit computes it. Lets the app check `pool.nullifierSpent` locally without revealing anything.
 */
export function noteNullifier(note: Note): bigint {
  // The proof library feeds the circuit hash(scope) = keccak256(uint256 scope) >> 8.
  const scopeHash = BigInt(keccak256(encodePacked(["uint256"], [BigInt(note.pool)]))) >> 8n;
  return poseidon2([scopeHash, noteIdentity(note).secretScalar]);
}
