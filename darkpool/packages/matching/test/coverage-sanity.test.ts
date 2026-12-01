import { expect, it } from "vitest";
import fc from "fast-check";
import { runBatch } from "../src/index";

// Guards against vacuous property tests: random crossing books must actually trade most of the time.
it("random books trade in a meaningful fraction of runs", () => {
  const BASE = "0x00000000000000000000000000000000000000b1";
  const QUOTE = "0x00000000000000000000000000000000000000c2";
  const Z = "0x0000000000000000000000000000000000000000";
  let traded = 0;
  const runs = 300;
  fc.assert(
    fc.property(fc.array(fc.tuple(fc.boolean(), fc.bigInt({ min: 1n, max: 100n }), fc.bigInt({ min: 35n, max: 45n })), { minLength: 4, maxLength: 12 }), (specs) => {
      const orders = specs.map(([ask, units, px], i) => {
        const base = units * 10n ** 17n;
        const quote = (base * px * 10n ** 6n) / 10n ** 18n;
        return {
          handle: `x${i}`, orderHash: `0x${(i + 1).toString(16).padStart(64, "0")}` as `0x${string}`, maker: `0x${(i + 1).toString(16).padStart(40, "0")}`,
          sellToken: ask ? BASE : QUOTE, buyToken: ask ? QUOTE : BASE,
          sellAmount: ask ? base : quote, minBuyAmount: ask ? quote : base, maxBuyAmount: 0n, bought: 0n,
          minFillSell: 0n, maxFillPerBatch: 0n, minFillInterval: 0, validAfter: 0n, expiry: 10n ** 12n, counterparty: Z,
          sold: 0n, lastFillAt: 0, receivedAt: i, available: ask ? base : quote,
        };
      });
      if (runBatch({ base: BASE, quote: QUOTE }, orders, { now: 1, feeBps: 0 }).fills.length) traded++;
    }),
    { numRuns: runs },
  );
  expect(traded / runs).toBeGreaterThan(0.5);
});
