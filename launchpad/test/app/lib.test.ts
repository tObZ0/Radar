import { parseEther } from "viem";
import { describe, expect, it } from "vitest";
import { amount, parseAmount, pct, price } from "@/lib/format";
import { hashTerms, keysFromSeed, permitDigest, signDigest, verifyDigest, type LaunchTerms } from "@/lib/permit";
import { alertSchema, launchSchema } from "@/lib/validation";
import { exampleAssistant } from "@/server/ai-example";

describe("formatting", () => {
  it("never rounds progress up to 100%", () => { expect([pct(0), pct(9999), pct(10_000), pct(7205)]).toEqual(["0%", "99.9%", "100%", "72.0%"]); });
  it("keeps small prices readable", () => { expect(price(0.00000009375)).toBe("0.0₇9375"); expect(price(0)).toBe("0"); expect(amount(1234.5)).toBe("1,235"); });
  it("parses only plain amounts", () => { expect(parseAmount("1,000.5")).toBe(parseEther("1000.5")); for (const bad of ["", ".", "-1", "1e5", "0x10", "1.1234567890123456789", "abc"]) expect(parseAmount(bad)).toBeNull(); });
});
describe("permits", () => {
  const keys = keysFromSeed(`0x${"11".repeat(32)}`);
  const a = (n: string) => `0x${n.repeat(20)}` as `0x${string}`, b32 = (n: string) => `0x${n.repeat(32)}` as `0x${string}`;
  const terms: LaunchTerms = { creator: a("01"), kind: 1, name: "Harbor", symbol: "HRBR", metadataHash: b32("02"), quote: a("03"), target: 300n, buyTaxBps: 200, sellTaxBps: 300, maxSharesPerWallet: 0, salt: b32("04") };
  const domain = { chainId: 1952, gate: a("05"), factory: a("06") };
  const digest = (t = terms, d = domain, id = b32("07"), exp = 9n) => permitDigest(d, hashTerms(t), id, exp);
  const sig = signDigest(digest(), keys.secretKey);
  it("verifies the signed terms", () => expect(verifyDigest(digest(), sig, keys.publicKey)).toBe(true));
  it.each(Object.keys(terms))("fails if %s changes", (k) => {
    const v = terms[k as keyof LaunchTerms];
    const next = typeof v === "bigint" ? v + 1n : typeof v === "number" ? v + 1 : k === "name" || k === "symbol" ? `${v}X` : (`${v.slice(0, -1)}f` as `0x${string}`);
    expect(verifyDigest(digest({ ...terms, [k]: next }), sig, keys.publicKey)).toBe(false);
  });
  it("is bound to chain, contracts, id and expiry", () => {
    for (const d of [digest(terms, { ...domain, chainId: 196 }), digest(terms, { ...domain, gate: a("08") }), digest(terms, { ...domain, factory: a("08") }), digest(terms, domain, b32("08")), digest(terms, domain, b32("07"), 10n)]) expect(verifyDigest(d, sig, keys.publicKey)).toBe(false);
  });
  it("rejects another key and malformed input", () => { expect(verifyDigest(digest(), sig, keysFromSeed(`0x${"12".repeat(32)}`).publicKey)).toBe(false); expect(verifyDigest(digest(), "0x1234", keys.publicKey)).toBe(false); });
});
describe("input limits", () => {
  const ok = { kind: "taxed", name: "Harbor Grid", symbol: "hrbr", description: "Shared battery storage for ports.", quote: "OKB", buyTaxPct: 1, sellTaxPct: 5 };
  it("accepts a normal launch and upper-cases the ticker", () => expect(launchSchema.parse(ok).symbol).toBe("HRBR"));
  it.each([{ name: "é".repeat(17) }, { name: "a\u202Eb" }, { symbol: "A" }, { symbol: "A-B" }, { description: "short" }, { description: "x".repeat(601) }, { buyTaxPct: 0 }, { sellTaxPct: 6 }, { sellTaxPct: 1.5 }, { walletLimitShares: 1001 }, { website: "javascript:alert(1)" }, { website: "http://a.b" }, { image: "../x" }])("rejects %j", (bad) => expect(launchSchema.safeParse({ ...ok, ...bad }).success).toBe(false));
  it("bounds alert thresholds", () => { expect(alertSchema.safeParse({ token: "x", type: "progress", threshold: 100 }).success).toBe(false); expect(alertSchema.safeParse({ token: "x", type: "price_down", threshold: 50 }).success).toBe(true); });
});
describe("example assistant", () => {
  it("changes only what is asked", () => {
    const first = exampleAssistant([{ role: "user", content: "Library lending software. Reward holders with 2% tax" }], null).suggestion;
    expect(first).toMatchObject({ launchType: "taxed", buyTaxPct: 2, sellTaxPct: 2 });
    const next = exampleAssistant([{ role: "user", content: "x" }, { role: "assistant", content: "y" }, { role: "user", content: "set sell tax to 4%" }], first).suggestion;
    expect(next).toMatchObject({ name: first.name, buyTaxPct: 2, sellTaxPct: 4 });
  });
});
