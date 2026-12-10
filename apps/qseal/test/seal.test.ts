import { describe, expect, it } from "vitest";
import {
  LEN, W, chain, commitmentDigest, digestToDigits, generateKeypair, memoFor, sealCommitment,
  shortFingerprint, sign, verify, verifyCertificate, type CoinCommitment,
} from "@/lib/seal";

const commitment: CoinCommitment = {
  v: 1, name: "Test Coin", symbol: "TEST", description: "hello", imageSha256: "ab".repeat(32),
  pair: "WBTC", pairMint: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
  creator: "11111111111111111111111111111111", mint: "So11111111111111111111111111111111111111112",
  sealedAt: "2026-12-10T00:00:00.000Z",
};

describe("WOTS primitives", () => {
  it("checksum digits make 67 total and stay within base 16", () => {
    const d = digestToDigits(new Uint8Array(32));
    expect(d).toHaveLength(LEN);
    expect(d.every((x) => x >= 0 && x < W)).toBe(true);
    // all-zero digest -> checksum 64*15 = 960 = 0x3c0
    expect(d.slice(64)).toEqual([3, 12, 0]);
  });

  it("chain composes: chain(chain(x,0,a),a,b) == chain(x,0,a+b)", () => {
    const x = new Uint8Array(32).fill(7), seed = new Uint8Array(32).fill(1);
    expect(chain(chain(x, 0, 5, 3, seed), 5, 4, 3, seed)).toEqual(chain(x, 0, 9, 3, seed));
  });

  it("signs and verifies; rejects a different digest", () => {
    const kp = generateKeypair();
    const digest = commitmentDigest(commitment);
    const { signature } = sign(kp, digest);
    expect(verify(kp.fingerprint, kp.pubSeed, digest, signature)).toBe(true);
    const other = digest.slice(); other[0] = other[0]! ^ 1;
    expect(verify(kp.fingerprint, kp.pubSeed, other, signature)).toBe(false);
  });

  it("is deterministic for fixed seeds", () => {
    const s = { secretSeed: new Uint8Array(32).fill(9), pubSeed: new Uint8Array(32).fill(4) };
    const a = sealCommitment(commitment, { secretSeed: s.secretSeed.slice(), pubSeed: s.pubSeed });
    const b = sealCommitment(commitment, { secretSeed: s.secretSeed.slice(), pubSeed: s.pubSeed });
    expect(a.certificate.fingerprint).toBe(b.certificate.fingerprint);
  });
});

describe("certificates", () => {
  it("round trips and detects tampering", () => {
    const { certificate } = sealCommitment(commitment);
    expect(verifyCertificate(certificate)).toBe(true);
    expect(verifyCertificate({ ...certificate, commitment: { ...commitment, name: "Evil" } })).toBe(false);
    const sig = certificate.signature;
    const flipped = (sig[0] === "0" ? "1" : "0") + sig.slice(1);
    expect(verifyCertificate({ ...certificate, signature: flipped })).toBe(false);
    expect(verifyCertificate({ ...certificate, fingerprint: "00".repeat(32) })).toBe(false);
  });

  it("formats memo and short fingerprint", () => {
    const { certificate } = sealCommitment(commitment);
    expect(shortFingerprint(certificate.fingerprint)).toMatch(/^QS1-[0-9A-F]{4}(-[0-9A-F]{4}){3}$/);
    const memo = memoFor(certificate);
    expect(memo).toContain(certificate.fingerprint);
    expect(new TextEncoder().encode(memo).length).toBeLessThan(566);
  });
});
