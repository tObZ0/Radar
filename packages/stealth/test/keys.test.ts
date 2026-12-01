import { describe, expect, it } from "vitest";
import { keccak256, toHex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { KEY_DERIVATION_MESSAGE, deriveKeysFromSignature, keysFromPrivateKeys, publicKeyOf, signaturesMatch } from "../src";
import { ref } from "./reference";

describe("key derivation", () => {
  it("message is frozen (changing it changes every user's keys)", () => {
    expect(keccak256(toHex(KEY_DERIVATION_MESSAGE))).toMatchInlineSnapshot(`"0x06491979009b891bb307b7ea0f41f897aa9f2ba0e7167bc13e7ca8d644ca6edc"`);
  });

  it("matches the reference SDK for real wallet signatures", async () => {
    for (let i = 0; i < 10; i++) {
      const wallet = privateKeyToAccount(generatePrivateKey());
      const sig = await wallet.signMessage({ message: KEY_DERIVATION_MESSAGE });
      const mine = deriveKeysFromSignature(sig);
      const theirs = ref.generateKeysFromSignature(sig);
      expect(mine).toEqual(theirs);
    }
  });

  it("is deterministic for a deterministic (RFC 6979) wallet", async () => {
    const wallet = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
    const a = await wallet.signMessage({ message: KEY_DERIVATION_MESSAGE });
    const b = await wallet.signMessage({ message: KEY_DERIVATION_MESSAGE });
    expect(signaturesMatch(a, b)).toBe(true);
    expect(deriveKeysFromSignature(a)).toEqual(deriveKeysFromSignature(b));
  });

  it("rejects signatures that are not 65 bytes, and mismatched pairs", () => {
    expect(() => deriveKeysFromSignature("0x1234")).toThrow(/65-byte/);
    expect(() => deriveKeysFromSignature(`0x${"ab".repeat(64)}` as `0x${string}`)).toThrow(/65-byte/);
    expect(signaturesMatch(`0x${"11".repeat(65)}`, `0x${"22".repeat(65)}`)).toBe(false);
    expect(signaturesMatch("0x11", "0x11")).toBe(false);
  });

  it("validates private keys", () => {
    expect(() => keysFromPrivateKeys(`0x${"00".repeat(32)}`, `0x${"01".repeat(32)}`)).toThrow(/spending key/);
    expect(() => publicKeyOf(`0x${"ff".repeat(32)}`)).toThrow(); // >= curve order
    expect(publicKeyOf(`0x${"00".repeat(31)}01`)).toBe("0x0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798"); // G
  });
});
