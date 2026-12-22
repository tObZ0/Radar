import { describe, expect, it } from "vitest";
import {
  FIRST_RUNE_HEIGHT, RESERVED, U128_MAX, commitmentHex, decodeEtching, encodeEtching, formatAmount, formatSpacedName, intToName,
  minimumAtHeight, nameToInt, parseAmount, parseSpacedName, sanitizeSpacedName, toScriptHex, unlockHeight, type Etching,
} from "./index";

const base: Etching = { name: "TESTRUNE", spacers: 0, divisibility: 0, premine: 1n, turbo: false };

describe("names", () => {
  // Vectors from ordinals/ord crates/ordinals/src/rune.rs
  it.each([[0n, "A"], [25n, "Z"], [26n, "AA"], [51n, "AZ"], [52n, "BA"], [U128_MAX, "BCGDENLQRQWDSLRUGSNLBTMFIJAV"], [RESERVED, "A".repeat(27)]])("%s <-> %s", (n, s) => {
    expect(intToName(n)).toBe(s);
    expect(nameToInt(s)).toBe(n);
  });

  it("normalises typing and round-trips spacers", () => {
    expect(sanitizeSpacedName("dog go.to--the moon ")).toBe("DOG•GO•TO•THE•MOON•");
    expect(sanitizeSpacedName(" •1a")).toBe("A");
    expect(sanitizeSpacedName("a".repeat(40))).toHaveLength(26);
    const s = parseSpacedName("dog go to the moon ");
    expect(s.name).toBe("DOGGOTOTHEMOON");
    expect(formatSpacedName(s)).toBe("DOG•GO•TO•THE•MOON");
  });
});

describe("unlock schedule (reference vectors)", () => {
  const S = FIRST_RUNE_HEIGHT;
  it.each([
    [0, "AAAAAAAAAAAAA"], [S - 1, "AAAAAAAAAAAAA"], [S, "ZZYZXBRKWXVA"], [S + 1, "ZZXZUDIVTVQA"], [S + 17500 - 1, "AAAAAAAAAAAA"],
    [S + 17500 * 7, "ZZYZY"], [S + 17500 * 8, "ZZZA"], [S + 17500 * 10 - 2, "AAC"], [S + 209_999, "A"], [S + 210_000, "A"],
  ])("minimum at %i is %s", (h, s) => expect(intToName(minimumAtHeight(h))).toBe(s));

  it("unlockHeight is the first block that allows the name", () => {
    for (const n of ["ZZYZXBRKWXVA", "BITCOIN", "MOON", "ZZZ", "A"]) {
      const h = unlockHeight(n);
      expect(minimumAtHeight(h) <= nameToInt(n)).toBe(true);
      if (h > S) expect(minimumAtHeight(h - 1) > nameToInt(n)).toBe(true);
    }
  });
});

describe("runestone", () => {
  // Output scripts of real etchings in mainnet block 840000.
  it.each([
    ["e79134080a83fe3e0e06ed6990c5a9b63b362313341745707a2bff7d788a1375", "DOG•GO•TO•THE•MOON", "6a5d2102010487a1c3f0c0ebf7fb9d01010503d4040595e80706808084fea6dee1111601"],
    ["7b66f3ca78ae7a5f7d787f8ede379f8d1cd380bda75363c1f5c9dcfcceec31f5", null, "6a5d1c020104c4a1a8e18bbd8af58c830103880805c8530680a4ca9d4e1602"],
    ["1be13de5f16981f21c94e608cc6fd1d81c15691db47fe5405c0f28aef436fc6b", null, "6a5d25020704c8d9a7c4e4dae9b58c8e0505ddf20703a00401050680c8afa0250aa08d060ef4b233"],
  ])("decodes mainnet etching %s", (_tx, name, script) => {
    const e = decodeEtching(script)!;
    if (name) expect(formatSpacedName(e)).toBe(name);
    // Field order is free on-chain, so compare meaning rather than bytes.
    expect(decodeEtching(toScriptHex(encodeEtching(e)))).toEqual(e);
    expect(toScriptHex(encodeEtching(e))).toHaveLength(script.length);
  });

  it("reproduces mainnet DOG•GO•TO•THE•MOON byte for byte", () => {
    const { name, spacers } = parseSpacedName("DOG GO TO THE MOON");
    const e: Etching = { name, spacers, divisibility: 5, symbol: "🐕", premine: 100_000_000_000n * 10n ** 5n, turbo: false, pointer: 1 };
    expect(toScriptHex(encodeEtching(e))).toBe("6a5d2102010487a1c3f0c0ebf7fb9d01010503d4040595e80706808084fea6dee1111601");
  });

  it("switches to OP_PUSHDATA1 above 75 bytes", () => {
    const third = U128_MAX / 3n;
    const e: Etching = { ...base, name: "Z".repeat(26), spacers: (1 << 25) - 1, divisibility: 38, symbol: "🐕", premine: third, terms: { amount: third, cap: 1n, heightStart: (1n << 64n) - 1n, heightEnd: (1n << 64n) - 1n }, turbo: true };
    const script = toScriptHex(encodeEtching(e));
    expect(script.slice(4, 6)).toBe("4c");
    expect(decodeEtching(script)).toEqual({ ...e, pointer: undefined });
  });

  it("rejects malformed etchings", () => {
    const bad = (p: Partial<Etching>) => () => encodeEtching({ ...base, ...p });
    expect(bad({ name: "" })).toThrow(/name/);
    expect(bad({ name: "A".repeat(27) })).toThrow(/26/);
    expect(bad({ premine: 0n })).toThrow(/zero/);
    expect(bad({ divisibility: 39 })).toThrow(/Decimals/);
    expect(bad({ premine: U128_MAX, terms: { amount: 1n, cap: 1n } })).toThrow(/too large/);
    expect(decodeEtching("6a5d")).toBeNull();
    expect(decodeEtching("76a914")).toBeNull();
  });

  it("commitment is the little-endian name", () => {
    expect(commitmentHex("A")).toBe("");
    expect(commitmentHex(intToName(256n))).toBe("0001");
  });
});

describe("amounts", () => {
  it("parses and formats", () => {
    expect(parseAmount("1,000.5", 2)).toBe(100050n);
    expect(formatAmount(100050n, 2)).toBe("1,000.5");
    expect(formatAmount(5n, 3)).toBe("0.005");
    expect(formatAmount(1000n, 0)).toBe("1,000");
    for (const s of ["", "-1", "1e9", "abc"]) expect(() => parseAmount(s, 0)).toThrow();
    expect(() => parseAmount("1.5", 0)).toThrow(/Whole/);
  });
});
