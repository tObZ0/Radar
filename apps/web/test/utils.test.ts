import { describe, expect, it } from "vitest";
import { fmtUsd, shortAddr, units } from "../src/lib/utils";

describe("utils", () => {
  it("converts raw units exactly for display", () => {
    expect(units("1000000000000000000", 18)).toBe(1);
    expect(units("1500000", 6)).toBe(1.5);
    expect(units("-25", 1)).toBe(-2.5);
    expect(units("5", 18)).toBe(5e-18);
    expect(units(null, 18)).toBeNull();
    expect(units("1", null)).toBeNull();
  });
  it("formats USD and never invents values", () => {
    expect(fmtUsd(null)).toBe("—");
    expect(fmtUsd(Number.NaN)).toBe("—");
    expect(fmtUsd(1234.5)).toBe("$1,234.50");
    expect(fmtUsd(2_500_000, { compact: true })).toBe("$2.50M");
  });
  it("shortens addresses", () => {
    expect(shortAddr("0x1234567890abcdef1234567890abcdef12345678")).toBe("0x1234…5678");
    expect(shortAddr(null)).toBe("—");
  });
});
