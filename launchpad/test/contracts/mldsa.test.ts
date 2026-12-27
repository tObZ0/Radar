import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { concatHex, toHex, type Hex } from "viem";
import { keys, setup } from "./helpers.ts";

type Ctx = Awaited<ReturnType<typeof setup>>;
// Deterministic pseudo-random bytes, so failures reproduce.
const bytes = (n: number, s: number) => { let x = s * 2654435761 >>> 0; return Uint8Array.from({ length: n }, () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x & 255; }); };

describe("MLDSA65Verifier against an independent FIPS 204 implementation", () => {
  let c: Ctx;
  const run = async (data: Hex) => BigInt((await c.pub.call({ to: c.d.verifier, data, gas: 60_000_000n })).data!);
  const input = (pk: Uint8Array, sig: Uint8Array, msg: Uint8Array) => concatHex([toHex(pk), toHex(sig), toHex(msg)]);
  before(async () => { c = await setup(); });

  it("accepts valid signatures over many keys and message lengths", async () => {
    for (const [i, len] of [0, 1, 32, 69, 70, 71, 135, 136, 300, 1000].entries()) {
      const k = ml_dsa65.keygen(bytes(32, i + 1));
      const msg = bytes(len, i + 50);
      const sig = ml_dsa65.sign(msg, k.secretKey);
      assert.equal(await run(input(k.publicKey, sig, msg)), 1n, `length ${len}`);
    }
  });

  it("agrees with the reference on corrupted input in every region", async () => {
    const msg = bytes(32, 9);
    const sig = ml_dsa65.sign(msg, keys.secretKey);
    const at = (a: Uint8Array, i: number) => { const b = a.slice(); b[i] ^= 1; return b; };
    // challenge hash, z, hint indices, hint counters
    for (const i of [0, 47, 48, 1500, 3247, 3248, 3300, 3303, 3308]) {
      const bad = at(sig, i);
      let expected = 0n; try { expected = ml_dsa65.verify(bad, msg, keys.publicKey) ? 1n : 0n; } catch { /* reference rejects the encoding */ }
      assert.equal(expected, 0n);
      assert.equal(await run(input(keys.publicKey, bad, msg)), 0n, `signature byte ${i}`);
    }
    for (const i of [0, 31, 32, 1951]) assert.equal(await run(input(at(keys.publicKey, i), sig, msg)), 0n, `key byte ${i}`);
    assert.equal(await run(input(keys.publicKey, sig, at(msg, 31))), 0n);
  });

  it("rejects an out-of-range response vector and a non-canonical hint", async () => {
    const msg = bytes(32, 3);
    const sig = ml_dsa65.sign(msg, keys.secretKey);
    const zeroZ = sig.slice(); zeroZ.fill(0, 48, 53);
    assert.equal(await run(input(keys.publicKey, zeroZ, msg)), 0n);
    const hint = sig.slice(); hint[3248 + 54] = 200;
    assert.equal(await run(input(keys.publicKey, hint, msg)), 0n);
  });

  it("returns 0 rather than reverting on short input, and reports its cost", async (t) => {
    assert.equal(await run("0x"), 0n);
    assert.equal(await run(toHex(new Uint8Array(5260))), 0n);
    const msg = bytes(32, 4);
    const gas = await c.pub.estimateGas({ account: c.owner, to: c.d.verifier, data: input(keys.publicKey, ml_dsa65.sign(msg, keys.secretKey), msg) });
    t.diagnostic(`verification gas incl. calldata: ${gas}`);
    assert.ok(gas < 20_000_000n);
  });
});
