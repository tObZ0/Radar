import { describe, expect, it } from "vitest";
import { summarizeBlocks, type PulseBlock } from "./pulse";

const A = "0x00000000000000000000000000000000000000aa";
const B = "0x00000000000000000000000000000000000000bb";
const DEX = "0x00000000000000000000000000000000000000d1";
const NFT = "0x00000000000000000000000000000000000000d2";

const blk = (n: number, tsMs: number, txs: PulseBlock["transactions"], extra: Partial<PulseBlock> = {}): PulseBlock => ({
  number: BigInt(n),
  timestamp: BigInt(Math.floor(tsMs / 1000)),
  gasUsed: 15_000_000n,
  gasLimit: 30_000_000n,
  baseFeePerGas: 100n,
  transactions: txs,
  ...extra,
});

describe("summarizeBlocks", () => {
  const blocks = [
    // deliberately out of order
    blk(12, 2_000, [{ hash: "0x3", from: B, to: DEX, input: "0x38ed1739aaaa" }]),
    blk(10, 0, [
      { hash: "0x1", from: A, to: DEX, input: "0x38ed1739ffff" },
      { hash: "0x2", from: A, to: null, input: "0x6080" },
    ]),
    blk(11, 1_000, [
      { hash: "0x4", from: A.toUpperCase().replace("0X", "0x"), to: NFT, input: "0xa0712d68" },
      { hash: "0x5", from: B, to: A, input: "0x" },
    ]),
  ];
  const s = summarizeBlocks(blocks, { top: 5 });

  it("measures the window from block timestamps", () => {
    expect(s.window).toEqual({ fromBlock: "10", toBlock: "12", blocks: 3, seconds: 2 });
    expect(s.head.number).toBe("12");
    expect(s.avgBlockTimeMs).toBe(1000);
  });
  it("computes throughput", () => {
    expect(s.txCount).toBe(5);
    expect(s.txPerSecond).toBe(2.5);
    expect(s.gasUsed).toBe("45000000");
    expect(s.mgasPerSecond).toBe(22.5);
    expect(s.avgBlockFullness).toBeCloseTo(0.5);
  });
  it("sums base fee paid", () => {
    expect(s.baseFeeWei).toBe("100");
    expect(s.baseFeePaidWei).toBe(String(100n * 45_000_000n));
  });
  it("finds deployments and ranks called contracts, senders and methods", () => {
    expect(s.deployments).toEqual([{ hash: "0x2", deployer: A, blockNumber: "10", contract: null }]);
    expect(s.topContracts[0]).toEqual({ address: DEX, txCount: 2, share: 0.4 });
    // plain value transfer to A is not a contract call
    expect(s.topContracts.map((c) => c.address)).not.toContain(A);
    expect(s.topSenders[0]).toMatchObject({ address: A, txCount: 3 });
    expect(s.topMethods[0]).toMatchObject({ selector: "0x38ed1739", txCount: 2 });
    expect(s.uniqueSenders).toBe(2);
  });
  it("reports unavailable figures as null instead of zero", () => {
    const one = summarizeBlocks([blk(1, 0, [], { baseFeePerGas: null })]);
    expect(one.avgBlockTimeMs).toBeNull();
    expect(one.txPerSecond).toBeNull();
    expect(one.baseFeeWei).toBeNull();
    expect(one.baseFeePaidWei).toBeNull();
  });
  it("rejects an empty sample", () => {
    expect(() => summarizeBlocks([])).toThrow();
  });
});
