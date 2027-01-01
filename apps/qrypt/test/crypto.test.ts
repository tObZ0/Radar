import { readFileSync } from "node:fs";
import { slh_dsa_sha2_128s } from "@noble/post-quantum/slh-dsa.js";
import { beforeAll, describe, expect, it } from "vitest";
import { ALGORITHMS, ALGORITHM_IDS } from "@/lib/pqc/algorithms";
import { fromHex } from "@/lib/pqc/encoding";
import { engine, type KeyPair } from "@/lib/pqc/engine";
import { preparePayload } from "@/lib/pqc/payload";

const sha = (text: string, alg: (typeof ALGORITHM_IDS)[number]) => preparePayload(alg, { text, encoding: "utf8", mode: "sha256" }).payload;

describe.each(ALGORITHM_IDS)("%s", (alg) => {
  const info = ALGORITHMS[alg];
  const payload = sha("Transfer 10 OKB to Alice", alg);
  let keys: KeyPair, other: KeyPair, signature: Uint8Array;
  beforeAll(() => {
    keys = engine.generate(alg);
    other = engine.generate(alg);
    signature = engine.sign(alg, keys.secretKey, payload);
  });

  it("generates keys of the standard sizes, different every time", () => {
    expect(keys.publicKey.length).toBe(info.publicKeyBytes);
    expect(keys.secretKey.length).toBe(info.secretKeyBytes);
    expect(keys.publicKey).not.toEqual(other.publicKey);
  });
  it("derives the public key from the private key", () => {
    expect(engine.publicKeyOf(alg, keys.secretKey)).toEqual(keys.publicKey);
  });
  it("signs and verifies", () => {
    expect(signature.length).toBe(info.signatureBytes);
    expect(engine.verify(alg, keys.publicKey, payload, signature)).toBe(true);
  });
  it("rejects a message with one character changed", () => {
    expect(engine.verify(alg, keys.publicKey, sha("Transfer 10 OKB to Alicf", alg), signature)).toBe(false);
  });
  it("rejects the wrong public key", () => {
    expect(engine.verify(alg, other.publicKey, payload, signature)).toBe(false);
  });
  it("rejects a signature with one bit flipped, wherever it is", () => {
    for (const at of [0, 40, Math.floor(signature.length / 2), signature.length - 1]) {
      const bad = signature.slice();
      bad[at]! ^= 1;
      expect(engine.verify(alg, keys.publicKey, payload, bad), `byte ${at}`).toBe(false);
    }
  });
  it("uses fresh randomness for each signature", () => {
    const again = engine.sign(alg, keys.secretKey, payload);
    expect(again).not.toEqual(signature);
    expect(engine.verify(alg, keys.publicKey, payload, again)).toBe(true);
  });
  it("refuses a corrupted private key instead of producing a useless signature", () => {
    const bad = keys.secretKey.slice();
    bad[alg === "ML-DSA-65" ? 70 : 60]! ^= 1;
    expect(() => engine.sign(alg, bad, payload)).toThrow(/damaged/);
  });
  it("reports wrong lengths as errors, not as invalid signatures", () => {
    expect(() => engine.verify(alg, keys.publicKey.slice(1), payload, signature)).toThrow(/length/);
    expect(() => engine.verify(alg, keys.publicKey, payload, signature.slice(1))).toThrow(/length/);
    expect(() => engine.sign(alg, new Uint8Array(3), payload)).toThrow(/length/);
  });
});

it("does not accept a signature from one algorithm under the other", () => {
  const k = engine.generate("ML-DSA-65");
  const p = sha("x", "ML-DSA-65");
  const s = engine.sign("ML-DSA-65", k.secretKey, p);
  expect(() => engine.verify("SLH-DSA-SHA2-128s", k.publicKey, p, s)).toThrow();
});

// The ML-DSA ACVP and Wycheproof vectors run in packages/xlayer-pqc (pnpm --filter xlayer-pqc test).
// Upstream has no SLH-DSA signature vectors, so NIST's are run here.
describe("NIST ACVP vectors for SLH-DSA-SHA2-128s (pure)", () => {
  const vectors = JSON.parse(readFileSync(new URL("../../../packages/xlayer-pqc/vectors/acvp_slhdsa_sha2_128s.json", import.meta.url), "utf8")) as {
    sigVer: { tcId: number; testPassed: boolean; reason: string; pk: string; message: string; context: string; signature: string }[];
    sigGen: { tcId: number; sk: string; message: string; context: string; signature: string }[];
  };
  it.each(vectors.sigVer)("sigVer $tcId: $reason", (v) => {
    let ok: boolean;
    try {
      ok = slh_dsa_sha2_128s.verify(fromHex(v.signature), fromHex(v.message), fromHex(v.pk), { context: fromHex(v.context) });
    } catch {
      ok = false; // wrong-size signatures
    }
    expect(ok).toBe(v.testPassed);
  });
  it.each(vectors.sigGen)("sigGen $tcId is byte-identical", (v) => {
    const sig = slh_dsa_sha2_128s.sign(fromHex(v.message), fromHex(v.sk), { context: fromHex(v.context), extraEntropy: false });
    expect(sig).toEqual(fromHex(v.signature));
  });
});
