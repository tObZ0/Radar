import { describe, expect, it } from "vitest";
import { type Address, type Hex } from "viem";
import {
  bech32Decode,
  checkShieldedAddress,
  formatZec,
  generateDeskKeyPair,
  hexToBytes,
  importDeskPrivateKey,
  openShieldedAddress,
  sealShieldedAddress,
} from "@stockpot/abi/shielded";
import { allocationLeaf, merkleProof, merkleRoot, splitPot, totalWeight, verifyProof, weightLeaves, weiToZat } from "../src/allocation.js";
import { zatToZecString } from "../src/zcash.js";

// --- a tiny bech32 encoder, only to build well-formed test addresses
const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
function polymod(values: number[]) {
  const gen = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= gen[i]!;
  }
  return chk >>> 0;
}
function encode(hrp: string, bytes: number[], m: boolean) {
  const data: number[] = [];
  let acc = 0;
  let bits = 0;
  for (const b of bytes) {
    acc = (acc << 8) | b;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      data.push((acc >> bits) & 31);
    }
  }
  if (bits) data.push((acc << (5 - bits)) & 31);
  const exp = [...hrp].map((c) => c.charCodeAt(0) >> 5).concat([0], [...hrp].map((c) => c.charCodeAt(0) & 31));
  const mod = polymod([...exp, ...data, 0, 0, 0, 0, 0, 0]) ^ (m ? 0x2bc830a3 : 1);
  const check = [0, 1, 2, 3, 4, 5].map((i) => (mod >> (5 * (5 - i))) & 31);
  return `${hrp}1${[...data, ...check].map((d) => CHARSET[d]).join("")}`;
}
const bytes = (n: number, seed: number) => Array.from({ length: n }, (_, i) => (i * 31 + seed) & 255);
const SAPLING = encode("zs", bytes(43, 7), false);
const UNIFIED = encode("u", bytes(150, 3), true);

describe("checkShieldedAddress", () => {
  it("accepts Sapling and Unified addresses", () => {
    expect(SAPLING).toHaveLength(78);
    expect(checkShieldedAddress(SAPLING)).toEqual({ ok: true, kind: "sapling", address: SAPLING });
    expect(checkShieldedAddress(`  ${UNIFIED.toUpperCase()} `)).toEqual({ ok: true, kind: "unified", address: UNIFIED });
  });

  it("refuses transparent, typo'd, wrong-network and non-Zcash addresses", () => {
    expect(checkShieldedAddress("t1Hsc1LR8yKnbbe3twRp88p6vFfC5t7DLbs").ok).toBe(false);
    expect(checkShieldedAddress("tex1s2rt77ggv6q989lr49rkgzmh5slsksa9khdgte").ok).toBe(false);
    expect(checkShieldedAddress("0x000000000000000000000000000000000000dEaD").ok).toBe(false);
    const typo = SAPLING.slice(0, 40) + (SAPLING[40] === "q" ? "p" : "q") + SAPLING.slice(41);
    const r = checkShieldedAddress(typo);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/typo/);
    expect(checkShieldedAddress(encode("ztestsapling", bytes(43, 1), false)).ok).toBe(false);
    expect(checkShieldedAddress(encode("ztestsapling", bytes(43, 1), false), "test").ok).toBe(true);
    expect(checkShieldedAddress(encode("u", bytes(150, 3), false)).ok).toBe(false); // bech32 where bech32m is required
    expect(bech32Decode("zs1mixedCASE")).toBeNull();
  });
});

describe("sealing a shielded address to the desk", () => {
  it("round-trips, differs every time and is bound to the holder's wallet", async () => {
    const { publicKeyHex, privateKeyPkcs8Base64 } = await generateDeskKeyPair();
    const pub = hexToBytes(publicKeyHex);
    expect(pub).toHaveLength(65);
    const holder = "0x00000000000000000000000000000000000000Aa";
    const a = await sealShieldedAddress(SAPLING, pub, holder);
    const b = await sealShieldedAddress(SAPLING, pub, holder);
    expect(a[0]).toBe(1);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
    expect(new TextDecoder().decode(a)).not.toContain(SAPLING.slice(4, 20));

    const key = await importDeskPrivateKey(privateKeyPkcs8Base64);
    expect(await openShieldedAddress(a, key, holder)).toBe(SAPLING);
    await expect(openShieldedAddress(a, key, "0x00000000000000000000000000000000000000Bb")).rejects.toThrow();
    const other = await generateDeskKeyPair();
    await expect(openShieldedAddress(a, await importDeskPrivateKey(other.privateKeyPkcs8Base64), holder)).rejects.toThrow();
  });
});

describe("allocations", () => {
  const ranked = [
    { address: "0x000000000000000000000000000000000000000a" as Address, loyalBalance: 300n, balance: 300n },
    { address: "0x000000000000000000000000000000000000000b" as Address, loyalBalance: 100n, balance: 150n },
    { address: "0x000000000000000000000000000000000000000c" as Address, loyalBalance: 100n, balance: 100n },
  ];
  let n = 0;
  const salt = (): Hex => `0x${(++n).toString(16).padStart(64, "0")}`;

  it("splits the settled ETH by loyal balance, with the remainder to the last holder", () => {
    const leaves = weightLeaves(ranked, salt);
    expect(totalWeight(leaves)).toBe(500n);
    const parts = splitPot(leaves, 1_000_000_000_000_001n);
    expect(parts).toEqual([600_000_000_000_000n, 200_000_000_000_000n, 200_000_000_000_001n]);
    expect(parts.reduce((s, p) => s + p, 0n)).toBe(1_000_000_000_000_001n);
  });

  it("commits to weights with a Merkle root every holder can check", () => {
    const pot = "0x00000000000000000000000000000000000000f0" as Address;
    const leaves = weightLeaves(ranked, salt);
    const hashes = leaves.map((l) => allocationLeaf(pot, 1n, 500n, l));
    const root = merkleRoot(hashes);
    hashes.forEach((h, i) => expect(verifyProof(h, merkleProof(hashes, i), root)).toBe(true));
    const forged = allocationLeaf(pot, 1n, 500n, { ...leaves[1]!, weight: 400n });
    expect(verifyProof(forged, merkleProof(hashes, 1), root)).toBe(false);
  });

  it("converts ETH to zatoshi and formats ZEC", () => {
    // 1 ETH = 12.5 ZEC
    expect(weiToZat(10n ** 16n, 1_250_000_000n)).toBe(12_500_000n);
    expect(zatToZecString(12_500_000n)).toBe("0.12500000");
    expect(formatZec(12_500_000n)).toBe("0.125");
    expect(formatZec(100_000_000n)).toBe("1");
  });
});
