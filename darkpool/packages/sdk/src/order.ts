import { encodeAbiParameters, hashStruct, hashTypedData, keccak256, type Address, type Hex, type TypedDataDomain } from "viem";

/** Mirrors OrderLib.Order (contracts/src/libraries/OrderLib.sol). */
export interface Order {
  maker: Address;
  sellToken: Address;
  buyToken: Address;
  sellAmount: bigint;
  minBuyAmount: bigint;
  /** 0 = unlimited. Caps cumulative gross buy-token received ("buy exactly N"). */
  maxBuyAmount: bigint;
  minFillSell: bigint;
  maxFillPerBatch: bigint;
  minFillInterval: number;
  validAfter: bigint;
  expiry: bigint;
  epoch: bigint;
  counterparty: Address;
  salt: Hex;
}

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as Address;

export const ORDER_TYPES = {
  Order: [
    { name: "maker", type: "address" },
    { name: "sellToken", type: "address" },
    { name: "buyToken", type: "address" },
    { name: "sellAmount", type: "uint128" },
    { name: "minBuyAmount", type: "uint128" },
    { name: "maxBuyAmount", type: "uint128" },
    { name: "minFillSell", type: "uint128" },
    { name: "maxFillPerBatch", type: "uint128" },
    { name: "minFillInterval", type: "uint32" },
    { name: "validAfter", type: "uint64" },
    { name: "expiry", type: "uint64" },
    { name: "epoch", type: "uint64" },
    { name: "counterparty", type: "address" },
    { name: "salt", type: "bytes32" },
  ],
} as const;

export const BATCH_TYPES = {
  Batch: [
    { name: "marketId", type: "bytes32" },
    { name: "batchId", type: "uint64" },
    { name: "priceX18", type: "uint256" },
    { name: "deadline", type: "uint64" },
    { name: "fills", type: "FillCommit[]" },
  ],
  FillCommit: [
    { name: "orderHash", type: "bytes32" },
    { name: "sellFilled", type: "uint128" },
    { name: "buyFilled", type: "uint128" },
  ],
} as const;

export function darkpoolDomain(chainId: number, settlement: Address): TypedDataDomain {
  return { name: "DARKPOOL", version: "1", chainId, verifyingContract: settlement };
}

/** EIP-712 struct hash: equals OrderLib.hashOrder and is the order's public identifier. */
export function orderHash(o: Order): Hex {
  return hashStruct({ data: o as unknown as Record<string, unknown>, primaryType: "Order", types: ORDER_TYPES });
}

/** Digest the maker signs; equals DarkPoolSettlement.orderDigest(order). */
export function orderDigest(o: Order, chainId: number, settlement: Address): Hex {
  return hashTypedData({ domain: darkpoolDomain(chainId, settlement), types: ORDER_TYPES, primaryType: "Order", message: o });
}

/** Typed-data payload for wallet signing (wagmi `signTypedData` / viem `signTypedData`). */
export function orderTypedData(o: Order, chainId: number, settlement: Address) {
  return { domain: darkpoolDomain(chainId, settlement), types: ORDER_TYPES, primaryType: "Order" as const, message: o };
}

export interface FillCommit {
  orderHash: Hex;
  sellFilled: bigint;
  buyFilled: bigint;
}

export function batchTypedData(
  b: { marketId: Hex; batchId: bigint; priceX18: bigint; deadline: bigint; fills: FillCommit[] },
  chainId: number,
  settlement: Address,
) {
  return { domain: darkpoolDomain(chainId, settlement), types: BATCH_TYPES, primaryType: "Batch" as const, message: b };
}

/** keccak256(abi.encode(base, quote)): equals DarkPoolSettlement.marketIdOf. */
export function marketId(base: Address, quote: Address): Hex {
  return keccak256(encodeAbiParameters([{ type: "address" }, { type: "address" }], [base, quote]));
}

// ── wire encoding (JSON-safe) ──

export type WireOrder = { [K in keyof Order]: string | number };

export function orderToWire(o: Order): WireOrder {
  return {
    maker: o.maker, sellToken: o.sellToken, buyToken: o.buyToken,
    sellAmount: o.sellAmount.toString(), minBuyAmount: o.minBuyAmount.toString(), maxBuyAmount: o.maxBuyAmount.toString(), minFillSell: o.minFillSell.toString(),
    maxFillPerBatch: o.maxFillPerBatch.toString(), minFillInterval: o.minFillInterval,
    validAfter: o.validAfter.toString(), expiry: o.expiry.toString(), epoch: o.epoch.toString(),
    counterparty: o.counterparty, salt: o.salt,
  };
}

export function orderFromWire(w: Record<string, unknown>): Order {
  const big = (k: string) => {
    const v = w[k];
    if (typeof v !== "string" || !/^\d+$/.test(v)) throw new Error(`order.${k}: expected decimal string`);
    return BigInt(v);
  };
  const addr = (k: string) => {
    const v = w[k];
    if (typeof v !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(v)) throw new Error(`order.${k}: expected address`);
    return v as Address;
  };
  const salt = w.salt;
  if (typeof salt !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(salt)) throw new Error("order.salt: expected bytes32");
  const mfi = Number(w.minFillInterval);
  if (!Number.isInteger(mfi) || mfi < 0 || mfi > 0xffffffff) throw new Error("order.minFillInterval: expected uint32");
  const o: Order = {
    maker: addr("maker"), sellToken: addr("sellToken"), buyToken: addr("buyToken"),
    sellAmount: big("sellAmount"), minBuyAmount: big("minBuyAmount"), maxBuyAmount: big("maxBuyAmount"), minFillSell: big("minFillSell"),
    maxFillPerBatch: big("maxFillPerBatch"), minFillInterval: mfi,
    validAfter: big("validAfter"), expiry: big("expiry"), epoch: big("epoch"),
    counterparty: addr("counterparty"), salt: salt as Hex,
  };
  const U128 = (1n << 128n) - 1n, U64 = (1n << 64n) - 1n;
  for (const k of ["sellAmount", "minBuyAmount", "maxBuyAmount", "minFillSell", "maxFillPerBatch"] as const) if (o[k] > U128) throw new Error(`order.${k}: exceeds uint128`);
  for (const k of ["validAfter", "expiry", "epoch"] as const) if (o[k] > U64) throw new Error(`order.${k}: exceeds uint64`);
  if (o.sellAmount === 0n) throw new Error("order.sellAmount: must be > 0");
  return o;
}
