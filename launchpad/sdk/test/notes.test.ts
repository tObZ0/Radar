import { describe, expect, it } from "vitest";
import { Group, generateProof } from "@semaphore-protocol/core";
import { createNote, decodeNote, encodeNote, noteNullifier, launchDigest, PROOF_DEPTH, poolScope, noteIdentity } from "../src/index.js";
import { localArtifacts } from "../scripts/artifacts.js";

const POOL = "0xf5059a5D33d5853360D16C683c16e67980206f36";

describe("notes", () => {
  it("round-trips through the text encoding", () => {
    const n = createNote(99901, POOL, 10n ** 19n);
    const d = decodeNote(encodeNote(n));
    expect(d).toEqual(n);
  });

  it("rejects malformed notes", () => {
    expect(() => decodeNote("hello")).toThrow();
    expect(() => decodeNote("nocturne-note-v1:1:0x0:1")).toThrow();
  });

  it("computes the same nullifier as the Semaphore circuit", async () => {
    const n = createNote(99901, POOL, 1n);
    const other = createNote(99901, POOL, 1n);
    const group = new Group([BigInt(other.commitment), BigInt(n.commitment)]);
    const proof = await generateProof(noteIdentity(n), group, 123n, poolScope(POOL), PROOF_DEPTH, localArtifacts());
    expect(BigInt(proof.nullifier)).toBe(noteNullifier(n));
  });

  it("binds every launch parameter into the digest", () => {
    const c = { name: "A", symbol: "A", totalSupply: 10n ** 18n, devAllocationBps: 0, bondAmount: 1n, lockDuration: 1n, payout: POOL } as const;
    const a = { identity: POOL, identityNonce: 0n, pool: POOL, relayer: POOL, relayerFee: 1n, deadline: 1n } as const;
    const d1 = launchDigest(99901, POOL, c, a);
    expect(launchDigest(99901, POOL, c, { ...a, relayerFee: 2n })).not.toBe(d1);
    expect(launchDigest(99901, POOL, { ...c, bondAmount: 2n }, a)).not.toBe(d1);
    expect(launchDigest(1, POOL, c, a)).not.toBe(d1);
  });
});
