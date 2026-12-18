import { describe, it, expect } from "vitest";
import { Prisma } from "@scribe/db";
import { plain } from "../src/lib/server/serialize";
import { hashPassword, verifyPassword } from "../src/lib/server/auth";
import { fmtRune, fmtBtc, fmtCap, U128_MAX_STR } from "../src/lib/utils";

describe("serialization", () => {
  it("renders Decimals and BigInts as exact strings, never in exponent notation", () => {
    const out = plain({ cap: new Prisma.Decimal(U128_MAX_STR), n: 2055900680524219742n, nested: [{ a: new Prisma.Decimal("10000000000000000") }], buf: Buffer.from("x") }) as Record<string, unknown>;
    expect(out.cap).toBe(U128_MAX_STR);
    expect(out.n).toBe("2055900680524219742");
    expect((out.nested as { a: string }[])[0]!.a).toBe("10000000000000000");
    expect(out.buf).toBeUndefined();
  });
});

describe("operator passwords", () => {
  it("hashes with scrypt and verifies", async () => {
    const h = await hashPassword("correct horse battery");
    expect(h.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("correct horse battery", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
  });
  it("rejects short passwords", async () => {
    await expect(hashPassword("short")).rejects.toThrow();
  });
});

describe("formatting", () => {
  it("formats rune amounts exactly using divisibility", () => {
    expect(fmtRune("10000000000000000", 5)).toBe("100,000,000,000");
    expect(fmtRune("123456", 2)).toBe("1,234.56");
    expect(fmtRune(U128_MAX_STR, 0)).toBe("340,282,366,920,938,463,463,374,607,431,768,211,455");
  });
  it("never reinterprets exponent strings", () => {
    expect(fmtRune("3.4e+38", 0)).toBe("3.4e+38");
  });
  it("labels the u128 cap as unlimited and keeps small BTC amounts visible", () => {
    expect(fmtCap(U128_MAX_STR)).toBe("unlimited");
    expect(fmtBtc(1033)).toBe("0.00001033 BTC");
  });
});
