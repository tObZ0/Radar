import { describe, expect, it } from "vitest";
import { ago, etchedAgo, exactUnits, pct, short, signedPct, toUnits } from "@/lib/format";
import { hashPassword, verifyPassword, DUMMY_HASH } from "@/lib/server/password";
import { rateLimit } from "@/lib/server/ratelimit";

describe("format", () => {
  it("renders exact base units without float rounding", () => {
    expect(exactUnits("100000000000000000001", 2)).toBe("1,000,000,000,000,000,000.01");
    expect(exactUnits("5", 3)).toBe("0.005");
    expect(exactUnits("-1500", 2)).toBe("-15");
    expect(exactUnits("1234", 0)).toBe("1,234");
  });
  it("converts to display units", () => {
    expect(toUnits("12345", 2)).toBe(123.45);
    expect(toUnits(null, 2)).toBe(0);
  });
  it("formats percentages and missing values", () => {
    expect(pct(0.1234)).toBe("12.34%");
    expect(pct(0.00000001)).toBe("<0.01%");
    expect(pct(null)).toBe("—");
    expect(signedPct(-0.05)).toBe("−5.0%");
  });
  it("shortens identifiers and ages", () => {
    expect(short("a".repeat(64))).toBe("aaaaaaaa…aaaaaa");
    expect(ago(new Date(Date.now() - 90_000))).toBe("1m ago");
    expect(etchedAgo({ id: "1:0", etchedAt: "2024-04-20T00:00:00Z" })).toBe("protocol genesis");
  });
});

describe("password", () => {
  it("hashes with a per-password salt and verifies", async () => {
    const a = await hashPassword("correct horse battery");
    const b = await hashPassword("correct horse battery");
    expect(a).not.toBe(b);
    expect(a.startsWith("scrypt$32768$8$1$")).toBe(true);
    expect(await verifyPassword("correct horse battery", a)).toBe(true);
    expect(await verifyPassword("wrong", a)).toBe(false);
  });
  it("rejects malformed hashes and never matches the dummy", async () => {
    expect(await verifyPassword("x", "plain")).toBe(false);
    expect(await verifyPassword("", DUMMY_HASH)).toBe(false);
  });
});

describe("rateLimit (memory fallback)", () => {
  it("blocks after the limit within a window", async () => {
    delete process.env.REDIS_URL;
    const key = `test:${Math.random()}`;
    const r = [];
    for (let i = 0; i < 4; i++) r.push(await rateLimit(key, 3, 60));
    expect(r.map((x) => x.ok)).toEqual([true, true, true, false]);
    expect(r[3]!.remaining).toBe(0);
  });
});
