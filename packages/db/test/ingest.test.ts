import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, upsertPool, insertPoolEvents, insertTransfers, recordBlocks, rollbackFrom, setCheckpoint, getCheckpoint } from "../src";

const CHAIN = 999_001; // test-only chain id, cleaned before/after

async function clean() {
  await prisma.poolEvent.deleteMany({ where: { chainId: CHAIN } });
  await prisma.pool.deleteMany({ where: { chainId: CHAIN } });
  await prisma.tokenTransfer.deleteMany({ where: { chainId: CHAIN } });
  await prisma.indexedBlock.deleteMany({ where: { chainId: CHAIN } });
  await prisma.indexerCheckpoint.deleteMany({ where: { chainId: CHAIN } });
}
beforeAll(clean);
afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("database persistence (PostgreSQL)", () => {
  it("upserts pools idempotently and normalizes addresses", async () => {
    const a = await upsertPool(prisma, { chainId: CHAIN, address: "0xABCDEF0000000000000000000000000000000001", dexId: "x", kind: "UNISWAP_V2", token0: "0xAA", token1: "0xBB" });
    const b = await upsertPool(prisma, { chainId: CHAIN, address: "0xabcdef0000000000000000000000000000000001", dexId: "x", kind: "UNISWAP_V2", token0: "0xaa", token1: "0xbb" });
    expect(a.id).toBe(b.id);
    expect(a.address).toBe("0xabcdef0000000000000000000000000000000001");
  });

  it("dedupes pool events by (chain, tx, logIndex) and stores uint256 amounts exactly", async () => {
    const pool = await prisma.pool.findFirstOrThrow({ where: { chainId: CHAIN } });
    const big = 2n ** 255n + 12345n;
    const ev = { chainId: CHAIN, poolId: pool.id, type: "SWAP" as const, txHash: "0xT1", logIndex: 0, blockNumber: 10n, blockHash: "0xH10", timestamp: new Date(), amount0: big, amount1: -5n };
    expect(await insertPoolEvents(prisma, [ev, { ...ev, logIndex: 1 }])).toBe(2);
    expect(await insertPoolEvents(prisma, [ev, { ...ev, txHash: "0xt1" }])).toBe(0);
    const row = await prisma.poolEvent.findFirstOrThrow({ where: { chainId: CHAIN, logIndex: 0 } });
    expect(row.amount0.toFixed()).toBe(big.toString());
    expect(row.amount1.toFixed()).toBe("-5");
  });

  it("dedupes transfers", async () => {
    const t = { chainId: CHAIN, txHash: "0xT2", logIndex: 3, blockNumber: 11n, blockHash: "0xH11", timestamp: new Date(), token: "0xTok", from: "0xA", to: "0xB", value: 1n };
    expect(await insertTransfers(prisma, [t])).toBe(1);
    expect(await insertTransfers(prisma, [t])).toBe(0);
  });

  it("rolls back data and checkpoints on reorg", async () => {
    await recordBlocks(prisma, [10n, 11n, 12n].map((n) => ({ chainId: CHAIN, number: n, hash: `0xh${n}`, parentHash: `0xh${n - 1n}`, timestamp: new Date() })));
    await setCheckpoint(prisma, CHAIN, "pools", 12n, "0xh12");
    await rollbackFrom(prisma, CHAIN, 11n);
    expect(await prisma.tokenTransfer.count({ where: { chainId: CHAIN } })).toBe(0);
    expect(await prisma.poolEvent.count({ where: { chainId: CHAIN } })).toBe(2);
    expect(await prisma.indexedBlock.count({ where: { chainId: CHAIN } })).toBe(1);
    expect((await getCheckpoint(prisma, CHAIN, "pools"))?.lastBlock).toBe(10n);
  });
});
