import { describe, expect, it } from "vitest";
import { encodeAbiParameters, encodeEventTopics, keccak256, toHex } from "viem";
import { erc20Abi, v2FactoryAbi, v2PairAbi, v3PoolAbi, v3FactoryAbi, ownableAbi } from "./abis";
import { decodeLog, eventKey, TOPICS } from "./decode";

const A = "0x1111111111111111111111111111111111111111";
const B = "0x2222222222222222222222222222222222222222";
const POOL = "0x3333333333333333333333333333333333333333";

describe("topic constants", () => {
  it("match keccak of the canonical signatures", () => {
    const sigs: Record<keyof typeof TOPICS, string> = {
      transfer: "Transfer(address,address,uint256)",
      v2Swap: "Swap(address,uint256,uint256,uint256,uint256,address)",
      v3Swap: "Swap(address,address,int256,int256,uint160,uint128,int24)",
      v2Mint: "Mint(address,uint256,uint256)",
      v2Burn: "Burn(address,uint256,uint256,address)",
      v2Sync: "Sync(uint112,uint112)",
      v3Mint: "Mint(address,address,int24,int24,uint128,uint256,uint256)",
      v3Burn: "Burn(address,int24,int24,uint128,uint256,uint256)",
      pairCreated: "PairCreated(address,address,address,uint256)",
      poolCreated: "PoolCreated(address,address,uint24,int24,address)",
      ownershipTransferred: "OwnershipTransferred(address,address)",
    };
    for (const [k, sig] of Object.entries(sigs)) expect(TOPICS[k as keyof typeof TOPICS]).toBe(keccak256(toHex(sig)));
  });
});

describe("decodeLog", () => {
  it("decodes ERC-20 Transfer", () => {
    const topics = encodeEventTopics({ abi: erc20Abi, eventName: "Transfer", args: { from: A, to: B } });
    const ev = decodeLog({ address: POOL, topics: topics as never, data: encodeAbiParameters([{ type: "uint256" }], [10n ** 18n]) });
    expect(ev).toMatchObject({ type: "transfer", value: 10n ** 18n, from: A, to: B });
  });
  it("ignores ERC-721 Transfer (4 topics)", () => {
    const topics = [TOPICS.transfer, `0x${"0".repeat(24)}${A.slice(2)}`, `0x${"0".repeat(24)}${B.slice(2)}`, toHex(5n, { size: 32 })];
    expect(decodeLog({ address: POOL, topics: topics as never, data: "0x" })).toBeNull();
  });
  it("decodes v2 Swap / Mint / Burn / Sync", () => {
    const swapTopics = encodeEventTopics({ abi: v2PairAbi, eventName: "Swap", args: { sender: A, to: B } });
    const swap = decodeLog({ address: POOL, topics: swapTopics as never, data: encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }, { type: "uint256" }, { type: "uint256" }], [1n, 0n, 0n, 2n]) });
    expect(swap).toMatchObject({ type: "v2_swap", amount0In: 1n, amount1Out: 2n });
    const burnTopics = encodeEventTopics({ abi: v2PairAbi, eventName: "Burn", args: { sender: A, to: B } });
    expect(decodeLog({ address: POOL, topics: burnTopics as never, data: encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }], [5n, 6n]) })).toMatchObject({ type: "v2_burn", amount0: 5n, amount1: 6n });
    const syncTopics = encodeEventTopics({ abi: v2PairAbi, eventName: "Sync" });
    expect(decodeLog({ address: POOL, topics: syncTopics as never, data: encodeAbiParameters([{ type: "uint112" }, { type: "uint112" }], [7n, 8n]) })).toMatchObject({ type: "v2_sync", reserve0: 7n });
  });
  it("decodes v3 Swap with signed amounts", () => {
    const topics = encodeEventTopics({ abi: v3PoolAbi, eventName: "Swap", args: { sender: A, recipient: B } });
    const data = encodeAbiParameters(
      [{ type: "int256" }, { type: "int256" }, { type: "uint160" }, { type: "uint128" }, { type: "int24" }],
      [-100n, 200n, 2n ** 96n, 1000n, -5],
    );
    expect(decodeLog({ address: POOL, topics: topics as never, data })).toMatchObject({ type: "v3_swap", amount0: -100n, amount1: 200n, tick: -5 });
  });
  it("decodes PairCreated and PoolCreated", () => {
    const pc = encodeEventTopics({ abi: v2FactoryAbi, eventName: "PairCreated", args: { token0: A, token1: B } });
    expect(decodeLog({ address: POOL, topics: pc as never, data: encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [POOL, 1n]) })).toMatchObject({ type: "pair_created", pool: POOL });
    const pl = encodeEventTopics({ abi: v3FactoryAbi, eventName: "PoolCreated", args: { token0: A, token1: B, fee: 3000 } });
    expect(decodeLog({ address: POOL, topics: pl as never, data: encodeAbiParameters([{ type: "int24" }, { type: "address" }], [60, POOL]) })).toMatchObject({ type: "pool_created", fee: 3000, pool: POOL });
  });
  it("decodes OwnershipTransferred", () => {
    const t = encodeEventTopics({ abi: ownableAbi, eventName: "OwnershipTransferred", args: { previousOwner: A, newOwner: B } });
    expect(decodeLog({ address: POOL, topics: t as never, data: "0x" })).toMatchObject({ type: "ownership_transferred", newOwner: B });
  });
  it("returns null for unknown topics and garbage", () => {
    expect(decodeLog({ address: POOL, topics: [keccak256(toHex("Nope()"))] as never, data: "0x" })).toBeNull();
    expect(decodeLog({ address: POOL, topics: [TOPICS.v2Swap] as never, data: "0x1234" })).toBeNull();
  });
  it("builds stable event keys", () => {
    expect(eventKey({ chainId: 56, txHash: "0xABC" as never, logIndex: 3 })).toBe("56:0xabc:3");
  });
});
