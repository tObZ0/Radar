import { describe, expect, it } from "vitest";
import { getAddress, numberToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  checkStealthAddress,
  computeStealthPrivateKey,
  encodeMetaAddress,
  formatMetaAddressURI,
  generateStealthAddress,
  keysFromPrivateKeys,
  matchAnnouncement,
  metaAddressFingerprint,
  metaAddressOf,
  parseMetaAddress,
  randomPrivateKey,
  type StealthKeys,
} from "../src";
import { ref } from "./reference";

const fixedKeys = keysFromPrivateKeys(
  "0x1111111111111111111111111111111111111111111111111111111111111111",
  "0x2222222222222222222222222222222222222222222222222222222222222222",
);
const EPH = "0x3333333333333333333333333333333333333333333333333333333333333333" as const;
const randomKeys = (): StealthKeys => keysFromPrivateKeys(randomPrivateKey(), randomPrivateKey());

describe("ERC-5564 scheme 1", () => {
  it("fixed vector: address, view tag and spending key agree with the reference SDK", () => {
    const uri = formatMetaAddressURI(metaAddressOf(fixedKeys));
    const mine = generateStealthAddress(metaAddressOf(fixedKeys), EPH);
    const theirs = ref.generateStealthAddress(uri, EPH);
    expect(mine.stealthAddress).toBe(getAddress(theirs.stealthAddress));
    expect(mine.ephemeralPublicKey).toBe(theirs.ephemeralPublicKey);
    expect(numberToHex(mine.viewTag, { size: 1 })).toBe(theirs.viewTag);
    // Pinned so a silent change to the maths is caught even if the SDK changed too.
    expect(mine).toMatchInlineSnapshot(`
      {
        "ephemeralPublicKey": "0x023c72addb4fdf09af94f0c94d7fe92a386a7e70cf8a1d85916386bb2535c7b1b1",
        "sharedSecretHash": "0x20f63cde5fe857844fbfda0a7599784a624dc4741b8bd076edfcbc857d7908c2",
        "stealthAddress": "0xD8606eD2ecDB71fdcb8cCA8fA1925ff84238f2a9",
        "viewTag": 32,
      }
    `);
  });

  it("randomised cross-check against the reference SDK (100 rounds)", () => {
    for (let i = 0; i < 100; i++) {
      const keys = randomKeys();
      const eph = randomPrivateKey();
      const mine = generateStealthAddress(metaAddressOf(keys), eph);
      const theirs = ref.generateStealthAddress(formatMetaAddressURI(metaAddressOf(keys)), eph);
      expect(mine.stealthAddress).toBe(getAddress(theirs.stealthAddress));
      expect(numberToHex(mine.viewTag, { size: 1 })).toBe(theirs.viewTag);

      const p = computeStealthPrivateKey({ ephemeralPublicKey: mine.ephemeralPublicKey, ...keys });
      expect(p).toBe(ref.computeStealthKey({ ephemeralPublicKey: mine.ephemeralPublicKey, spendingPrivateKey: keys.spendingPrivateKey, viewingPrivateKey: keys.viewingPrivateKey }));
      // The derived private key really controls the stealth address.
      expect(privateKeyToAccount(p).address).toBe(mine.stealthAddress);
      expect(
        ref.checkStealthAddress({
          ephemeralPublicKey: mine.ephemeralPublicKey,
          spendingPublicKey: keys.spendingPublicKey,
          userStealthAddress: mine.stealthAddress,
          viewingPrivateKey: keys.viewingPrivateKey,
          viewTag: numberToHex(mine.viewTag, { size: 1 }),
        }),
      ).toBe(true);
    }
  });

  it("recipient recognises its own payments and returns the sender's shared secret", () => {
    const keys = randomKeys();
    const g = generateStealthAddress(metaAddressOf(keys));
    expect(matchAnnouncement({ ...g }, keys)).toBe(g.sharedSecretHash);
    expect(matchAnnouncement({ stealthAddress: g.stealthAddress, ephemeralPublicKey: g.ephemeralPublicKey }, keys)).toBe(g.sharedSecretHash);
  });

  it("other identities do not match, and a wrong view tag short-circuits", () => {
    const alice = randomKeys();
    const bob = randomKeys();
    const g = generateStealthAddress(metaAddressOf(alice));
    expect(checkStealthAddress(g, bob)).toBe(false);
    expect(checkStealthAddress({ ...g, viewTag: (g.viewTag + 1) % 256 }, alice)).toBe(false);
    expect(checkStealthAddress({ ...g, stealthAddress: "0x000000000000000000000000000000000000dEaD" }, alice)).toBe(false);
  });

  it("never throws on hostile announcement data", () => {
    const keys = randomKeys();
    for (const ephemeralPublicKey of ["0x", "0x02", `0x04${"11".repeat(64)}`, `0x02${"ff".repeat(32)}`, `0x05${"11".repeat(32)}`] as const) {
      expect(matchAnnouncement({ stealthAddress: "0x000000000000000000000000000000000000dEaD", ephemeralPublicKey }, keys)).toBeNull();
    }
  });

  it("every payment to the same identity lands at a distinct address", () => {
    const meta = metaAddressOf(randomKeys());
    const seen = new Set(Array.from({ length: 50 }, () => generateStealthAddress(meta).stealthAddress));
    expect(seen.size).toBe(50);
  });
});

describe("stealth meta-address codec", () => {
  it("round-trips URI and bare forms", () => {
    const meta = metaAddressOf(fixedKeys);
    const uri = formatMetaAddressURI(meta);
    expect(uri).toMatch(/^st:elysium:0x0[23][0-9a-f]{64}0[23][0-9a-f]{64}$/);
    expect(parseMetaAddress(uri)).toEqual({ ...meta, chain: "elysium" });
    expect(parseMetaAddress(`  ${encodeMetaAddress(meta).toUpperCase().replace("0X", "0x")}  `)).toEqual({ ...meta, chain: undefined });
    expect(parseMetaAddress(`st:eth:${encodeMetaAddress(meta)}`).chain).toBe("eth");
  });

  it("accepts the single-key form", () => {
    const parsed = parseMetaAddress(fixedKeys.spendingPublicKey);
    expect(parsed.viewingPublicKey).toBe(fixedKeys.spendingPublicKey);
  });

  it("rejects malformed input and off-curve keys", () => {
    expect(() => parseMetaAddress("st:elysium")).toThrow();
    expect(() => parseMetaAddress("st::0x02")).toThrow();
    expect(() => parseMetaAddress("0xzz")).toThrow(/hex/);
    expect(() => parseMetaAddress(`0x${"02".repeat(40)}`)).toThrow(/33 or 66/);
    expect(() => parseMetaAddress(`0x02${"ff".repeat(32)}03${"ff".repeat(32)}`)).toThrow(/secp256k1/);
    expect(() => parseMetaAddress("0x000000000000000000000000000000000000dEaD")).toThrow();
  });

  it("fingerprints are stable and distinguish identities", () => {
    const a = metaAddressFingerprint(metaAddressOf(fixedKeys));
    expect(a).toMatch(/^[0-9A-F]{4}·[0-9A-F]{4}·[0-9A-F]{4}$/);
    expect(metaAddressFingerprint(metaAddressOf(fixedKeys))).toBe(a);
    expect(metaAddressFingerprint(metaAddressOf(randomKeys()))).not.toBe(a);
  });
});
