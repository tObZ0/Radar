import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Hex } from "viem";
import live from "./fixtures/elysium-runtime-code.json";
import { CANONICAL_FINGERPRINTS, bytecodeFingerprint, checkRuntimeCode } from "../src";
import { startEvm, type LocalEvm } from "./evm";

const liveAnnouncer = live.announcer as Hex;
const liveRegistry = live.registry as Hex;

describe("bytecodeFingerprint", () => {
  it("matches the pinned fingerprints for the live Elysium runtime code", () => {
    expect(bytecodeFingerprint(liveAnnouncer)).toBe(CANONICAL_FINGERPRINTS.announcer);
    expect(bytecodeFingerprint(liveRegistry)).toBe(CANONICAL_FINGERPRINTS.registry);
  });

  it("ignores PUSH32 immediates but not other bytes", () => {
    const a = `0x7f${"11".repeat(32)}00` as Hex;
    const b = `0x7f${"22".repeat(32)}00` as Hex;
    expect(bytecodeFingerprint(a)).toBe(bytecodeFingerprint(b));
    expect(bytecodeFingerprint("0x6001600200")).not.toBe(bytecodeFingerprint("0x6001600300"));
  });

  it("does not misread a 0x7f byte inside a smaller PUSH immediate as PUSH32", () => {
    // PUSH1 0x7f, then 32 bytes of code that must NOT be masked.
    const a = `0x607f${"01".repeat(32)}` as Hex;
    const b = `0x607f${"02".repeat(32)}` as Hex;
    expect(bytecodeFingerprint(a)).not.toBe(bytecodeFingerprint(b));
  });

  it("classifies code as verified / missing / mismatch", () => {
    expect(checkRuntimeCode(liveAnnouncer, CANONICAL_FINGERPRINTS.announcer)).toEqual({ status: "verified" });
    expect(checkRuntimeCode("0x", CANONICAL_FINGERPRINTS.announcer)).toEqual({ status: "missing" });
    expect(checkRuntimeCode(undefined, CANONICAL_FINGERPRINTS.announcer)).toEqual({ status: "missing" });
    expect(checkRuntimeCode(liveRegistry, CANONICAL_FINGERPRINTS.announcer).status).toBe("mismatch");
  });
});

describe("canonical creation bytecode", () => {
  let evm: LocalEvm;
  beforeAll(async () => {
    evm = await startEvm();
  });
  afterAll(async () => evm?.close());

  it("deploys to runtime code identical (modulo immutables) to Elysium mainnet", async () => {
    const { announcer, registry } = await evm.deployCanonical();
    const annCode = await evm.client.getCode({ address: announcer });
    const regCode = await evm.client.getCode({ address: registry });
    expect(annCode).toBe(liveAnnouncer); // announcer has no immutables: byte-identical
    expect(regCode).not.toBe(liveRegistry); // chain id / domain separator differ...
    expect(bytecodeFingerprint(regCode!)).toBe(CANONICAL_FINGERPRINTS.registry); // ...but the code is the same
  });
});
