import { describe, expect, it } from "vitest";
import { crossingFee, depth, formatAmount, parseAmount, priceToSqrtX96, sqrt, tokensPerEth } from "./math";

describe("math", () => {
  it("computes integer square roots", () => {
    for (const n of [0n, 1n, 2n, 15n, 16n, 17n, 10n ** 40n]) {
      const r = sqrt(n);
      expect(r * r <= n && (r + 1n) * (r + 1n) > n).toBe(true);
    }
  });
  it("converts prices to sqrtPriceX96 and back", () => {
    expect(priceToSqrtX96("1", 18)).toBe(2n ** 96n);
    expect(priceToSqrtX96("1000", 18)).toBe(2505414483750479311864138015696n);
    const usdc = tokensPerEth(priceToSqrtX96("3000", 6)!);
    expect(usdc).toBe(3000_000000n);
    const small = tokensPerEth(priceToSqrtX96("0.05", 8)!);
    expect(Number(small)).toBeCloseTo(0.05e8, -1);
  });
  it("rejects bad input", () => {
    for (const t of ["", "0", "-1", "abc", "1e3", "1,000", "."]) expect(priceToSqrtX96(t, 18)).toBeUndefined();
    expect(parseAmount("0.1234567", 6)).toBeUndefined();
    expect(parseAmount("0.123456", 6)).toBe(123456n);
  });
  it("matches the hook's fee, whichever side ETH is on", () => {
    expect(crossingFee(true, 10n ** 18n, 0n, 600)).toBe(6n * 10n ** 14n);
    expect(crossingFee(false, 0n, 999_400n, 600)).toBe(600n);
  });
  it("reports pool depth", () => {
    expect(depth(5n, 2n ** 96n)).toEqual({ eth: 5n, token: 5n });
    expect(depth(5n, 0n)).toEqual({ eth: 0n, token: 0n });
  });
  it("formats amounts", () => {
    expect(formatAmount(1234567890000000000000n, 18)).toBe("1,234.56");
    expect(formatAmount(600000000000000n, 18)).toBe("0.0006");
    expect(formatAmount(1n, 18)).toBe("0.000000000000000001");
    expect(formatAmount(0n, 18)).toBe("0");
    expect(formatAmount(12345678900000n, 6)).toBe("12,345,678");
  });
});
