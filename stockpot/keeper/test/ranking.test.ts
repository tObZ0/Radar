import { describe, expect, it } from "vitest";
import { rankHolders, withSlippage, type TransferLog } from "../src/ranking.js";

const Z = "0x0000000000000000000000000000000000000000" as const;
const CURVE = "0x00000000000000000000000000000000000000c0" as const;
const A = "0x000000000000000000000000000000000000000a" as const;
const B = "0x000000000000000000000000000000000000000b" as const;
const C = "0x00000000000000000000000000000000000000cc" as const;

let idx = 0;
const t = (from: `0x${string}`, to: `0x${string}`, value: bigint, block: number): TransferLog => ({
  from,
  to,
  value,
  blockNumber: BigInt(block),
  logIndex: idx++,
});

const mint = t(Z, CURVE, 1_000n, 1);

describe("rankHolders", () => {
  it("weights by the lowest balance held during the window", () => {
    const logs = [mint, t(CURVE, A, 100n, 5), t(CURVE, B, 50n, 6), t(A, CURVE, 40n, 12)];
    const r = rankHolders(logs, { windowStart: 10n, windowEnd: 20n, exclude: [CURVE] });
    expect(r).toEqual([
      { address: A, loyalBalance: 60n, balance: 60n },
      { address: B, loyalBalance: 50n, balance: 50n },
    ]);
  });

  it("gives nothing to wallets that buy inside the window (anti-snipe)", () => {
    const logs = [mint, t(CURVE, A, 100n, 5), t(CURVE, C, 900n, 19)];
    const r = rankHolders(logs, { windowStart: 10n, windowEnd: 20n, exclude: [CURVE] });
    expect(r.map((h) => h.address)).toEqual([A]);
  });

  it("buy-then-dump inside the window earns nothing and selling out mid-window drops a holder", () => {
    const logs = [mint, t(CURVE, A, 100n, 5), t(A, CURVE, 100n, 12), t(CURVE, A, 100n, 15)];
    const r = rankHolders(logs, { windowStart: 10n, windowEnd: 20n, exclude: [CURVE] });
    expect(r).toEqual([]);
  });

  it("ignores transfers after the window and excluded addresses, case-insensitively", () => {
    const logs = [mint, t(CURVE, A, 100n, 5), t(A, B, 100n, 30)];
    const r = rankHolders(logs, { windowStart: 10n, windowEnd: 20n, exclude: [CURVE.toUpperCase()] });
    expect(r).toEqual([{ address: A, loyalBalance: 100n, balance: 100n }]);
  });

  it("caps at the limit and breaks ties deterministically", () => {
    const logs = [mint, t(CURVE, B, 10n, 2), t(CURVE, A, 10n, 3), t(CURVE, C, 5n, 4)];
    const r = rankHolders(logs, { windowStart: 10n, windowEnd: 20n, exclude: [CURVE], limit: 2 });
    expect(r.map((h) => h.address)).toEqual([A, B]);
  });

  it("works when no transfer falls inside the window", () => {
    const logs = [mint, t(CURVE, A, 7n, 2)];
    expect(rankHolders(logs, { windowStart: 100n, windowEnd: 200n, exclude: [CURVE] })).toEqual([
      { address: A, loyalBalance: 7n, balance: 7n },
    ]);
  });

  it("processes logs in chain order even if given unsorted", () => {
    const logs = [t(A, CURVE, 40n, 12), t(CURVE, A, 100n, 5), mint];
    const r = rankHolders(logs, { windowStart: 10n, windowEnd: 20n, exclude: [CURVE] });
    expect(r[0]).toEqual({ address: A, loyalBalance: 60n, balance: 60n });
  });
});

describe("withSlippage", () => {
  it("applies basis points", () => {
    expect(withSlippage(10_000n, 100)).toBe(9_900n);
    expect(() => withSlippage(1n, 10_001)).toThrow();
  });
});
