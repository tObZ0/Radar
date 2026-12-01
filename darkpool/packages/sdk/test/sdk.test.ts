import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { encodeType } from "./encodeType";
import { generateKeyPair } from "@darkpool/crypto";
import {
  BATCH_TYPES, limitAmounts, openOrder, openStatus, ORDER_TYPES, orderDigest, orderFromWire, orderHash, orderToWire,
  orderTypedData, priceToX18, sealOrder, sealStatus, x18ToPrice, ZERO_ADDRESS, type Order,
} from "../src/index";

const SETTLEMENT = "0x5FbDB2315678afecb367f032d93F642f64180aa3" as const;
const sol = readFileSync(new URL("../../../contracts/src/libraries/OrderLib.sol", import.meta.url), "utf8");

const acct = privateKeyToAccount("0x00000000000000000000000000000000000000000000000000000000000000a1");
const order: Order = {
  maker: acct.address, sellToken: "0x00000000000000000000000000000000000000b1", buyToken: "0x00000000000000000000000000000000000000c2",
  sellAmount: 10n ** 19n, minBuyAmount: 400_000_000n, maxBuyAmount: 0n, minFillSell: 0n, maxFillPerBatch: 0n, minFillInterval: 0,
  validAfter: 0n, expiry: 1_900_000_000n, epoch: 0n, counterparty: ZERO_ADDRESS,
  salt: "0x1111111111111111111111111111111111111111111111111111111111111111",
};

describe("EIP-712 parity with OrderLib.sol", () => {
  it("Order type string matches the Solidity typehash preimage", () => {
    expect(sol).toContain(`"${encodeType("Order", ORDER_TYPES)}"`);
  });
  it("Batch type string matches", () => {
    expect(sol).toContain(`"${encodeType("Batch", BATCH_TYPES)}"`);
  });
  it("wallet signature over typed data recovers to the maker", async () => {
    const sig = await acct.signTypedData(orderTypedData(order, 99901, SETTLEMENT));
    const { recoverAddress } = await import("viem");
    expect(await recoverAddress({ hash: orderDigest(order, 99901, SETTLEMENT), signature: sig })).toBe(acct.address);
  });
});

describe("wire encoding", () => {
  it("round-trips", () => {
    expect(orderFromWire(orderToWire(order) as Record<string, unknown>)).toEqual(order);
    expect(orderHash(orderFromWire(orderToWire(order) as Record<string, unknown>))).toBe(orderHash(order));
  });
  it("rejects malformed and out-of-range fields", () => {
    const w = orderToWire(order) as Record<string, unknown>;
    expect(() => orderFromWire({ ...w, sellAmount: "-1" })).toThrow();
    expect(() => orderFromWire({ ...w, sellAmount: (1n << 128n).toString() })).toThrow();
    expect(() => orderFromWire({ ...w, maker: "0x123" })).toThrow();
    expect(() => orderFromWire({ ...w, salt: "0x00" })).toThrow();
    expect(() => orderFromWire({ ...w, sellAmount: "0" })).toThrow();
  });
});

describe("envelopes", () => {
  it("seal → open (matcher) → status → open (user)", async () => {
    const matcher = await generateKeyPair();
    const view = await generateKeyPair();
    const signature = await acct.signTypedData(orderTypedData(order, 99901, SETTLEMENT));
    const env = await sealOrder({ matcherKey: matcher.publicKey, chainId: 99901, settlement: SETTLEMENT, order, signature, viewKey: view.publicKey });
    expect(env.handle).toMatch(/^[0-9a-f]{32}$/);
    const opened = await openOrder(matcher, env, 99901, SETTLEMENT);
    expect(opened.order).toEqual(order);
    expect(opened.plaintext.signature).toBe(signature);

    const st = await sealStatus(opened.viewKey, { v: 1, handle: env.handle, orderHash: orderHash(order), state: "open", sold: "0", received: "0", updatedAt: 1 }, 1, 99901, SETTLEMENT);
    expect((await openStatus(view, st, 99901, SETTLEMENT)).state).toBe("open");
    await expect(openStatus(matcher, st, 99901, SETTLEMENT)).rejects.toThrow();
  });

  it("an envelope for one deployment cannot be opened for another, nor under another handle", async () => {
    const matcher = await generateKeyPair();
    const view = await generateKeyPair();
    const env = await sealOrder({ matcherKey: matcher.publicKey, chainId: 99801, settlement: SETTLEMENT, order, signature: "0x00", viewKey: view.publicKey });
    await expect(openOrder(matcher, env, 99901, SETTLEMENT)).rejects.toThrow();
    await expect(openOrder(matcher, { ...env, handle: "00".repeat(16) }, 99801, SETTLEMENT)).rejects.toThrow();
  });

  it("all envelopes have identical ciphertext length", async () => {
    const matcher = await generateKeyPair();
    const view = await generateKeyPair();
    const a = await sealOrder({ matcherKey: matcher.publicKey, chainId: 1, settlement: SETTLEMENT, order, signature: "0x00", viewKey: view.publicKey });
    const b = await sealOrder({ matcherKey: matcher.publicKey, chainId: 1, settlement: SETTLEMENT, order: { ...order, sellAmount: (1n << 127n) }, signature: `0x${"ab".repeat(65)}`, viewKey: view.publicKey });
    expect(a.ct.length).toBe(b.ct.length);
  });
});

describe("pricing", () => {
  it("converts human prices", () => {
    expect(priceToX18("40", 18, 6)).toBe(40_000_000n);
    expect(x18ToPrice(40_500_000n, 18, 6)).toBe("40.5");
  });
  it("limit orders round in the maker's favour", () => {
    const s = limitAmounts({ side: "sell", size: "1.5", limitPrice: "40.000001", baseDecimals: 18, quoteDecimals: 6 });
    expect(s).toEqual({ sellAmount: 1_500_000_000_000_000_000n, minBuyAmount: 60_000_002n, maxBuyAmount: 0n });
    const b = limitAmounts({ side: "buy", size: "1.5", limitPrice: "40.000001", baseDecimals: 18, quoteDecimals: 6 });
    expect(b).toEqual({ sellAmount: 60_000_001n, minBuyAmount: 1_500_000_000_000_000_000n, maxBuyAmount: 1_500_000_000_000_000_000n });
  });
});
