import { describe, expect, it } from "vitest";
import { decodeMetadata, encodeMetadata, safeUrl } from "@/lib/metadata";
import { curveBuyOut, countdown, pct } from "@/lib/format";

describe("metadata", () => {
  it("round-trips unicode and drops empty fields", () => {
    const uri = encodeMetadata({ description: "Payments rails — für alle ✓", category: "Payments", website: "https://relay.example", docs: "" });
    const m = decodeMetadata(uri)!;
    expect(m.description).toBe("Payments rails — für alle ✓");
    expect(m.website).toBe("https://relay.example/");
    expect(m.docs).toBeUndefined();
  });

  it("refuses non-http links and junk", () => {
    expect(safeUrl("javascript:alert(1)")).toBeUndefined();
    expect(decodeMetadata("data:application/json;base64,!!!")).toBeNull();
    expect(decodeMetadata("ipfs://x")).toBeNull();
    const uri = encodeMetadata({ description: "x", category: "AI", website: "javascript:alert(1)" });
    expect(decodeMetadata(uri)!.website).toBeUndefined();
  });
});

describe("format", () => {
  it("quotes the curve like the contract (1 ETH on a fresh curve)", () => {
    const out = curveBuyOut({
      virtualEth: 15n * 10n ** 17n,
      virtualToken: 1_073_000_000n * 10n ** 18n,
      realEth: 0n,
      tokensSold: 0n,
      curveSupply: 800_000_000n * 10n ** 18n,
      value: 10n ** 18n,
      feeBps: 100n,
    });
    // 1.073e9 - 1.5*1.073e9/2.49 ≈ 426.6M tokens
    expect(Number(out / 10n ** 18n)).toBeGreaterThan(426_000_000);
    expect(Number(out / 10n ** 18n)).toBeLessThan(427_000_000);
  });

  it("formats helpers", () => {
    expect(countdown(125, 0)).toBe("02:05");
    expect(pct(1n, 4n)).toBe(25);
  });
});
