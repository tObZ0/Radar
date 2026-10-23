import { describe, expect, it } from "vitest";
import { buildCandles } from "../src/lib/server/candles";

describe("buildCandles", () => {
  it("prices base in quote from swap legs and buckets OHLC", () => {
    // base = token0 (18 dec), quote = token1 (6 dec)
    const pts = [
      { ts: 1000, a0: -(10n ** 18n), a1: 2_000_000n, usd: 2 }, // 2.0
      { ts: 1100, a0: 10n ** 18n, a1: -3_000_000n, usd: 3 }, // 3.0
      { ts: 1950, a0: -(2n * 10n ** 18n), a1: 2_000_000n, usd: 2 }, // 1.0 (next bucket)
    ];
    const { candles, volume } = buildCandles(pts, { baseIs0: true, baseDecimals: 18, quoteDecimals: 6, bucketSec: 900 });
    expect(candles).toEqual([
      { time: 900, open: 2, high: 3, low: 2, close: 3 },
      { time: 1800, open: 1, high: 1, low: 1, close: 1 },
    ]);
    expect(volume).toEqual([{ time: 900, value: 5 }, { time: 1800, value: 2 }]);
  });
  it("handles base as token1 and skips zero legs / missing USD", () => {
    const { candles, volume } = buildCandles(
      [
        { ts: 0, a0: 5n, a1: 0n, usd: null },
        { ts: 10, a0: 4_000_000n, a1: -(10n ** 18n), usd: null },
      ],
      { baseIs0: false, baseDecimals: 18, quoteDecimals: 6, bucketSec: 60 },
    );
    expect(candles).toHaveLength(1);
    expect(candles[0]!.close).toBe(4);
    expect(volume).toHaveLength(0);
  });
});
