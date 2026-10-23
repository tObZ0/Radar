import { decodeEventLog, getAddress, type Address, type Hash, type Hex, type Log } from "viem";
import { erc20Abi, ownableAbi, v2FactoryAbi, v2PairAbi, v3FactoryAbi, v3PoolAbi } from "./abis";

export type DecodedEvent =
  | { type: "transfer"; token: Address; from: Address; to: Address; value: bigint }
  | { type: "v2_swap"; pool: Address; sender: Address; to: Address; amount0In: bigint; amount1In: bigint; amount0Out: bigint; amount1Out: bigint }
  | { type: "v3_swap"; pool: Address; sender: Address; recipient: Address; amount0: bigint; amount1: bigint; sqrtPriceX96: bigint; tick: number }
  | { type: "v2_mint"; pool: Address; sender: Address; amount0: bigint; amount1: bigint }
  | { type: "v2_burn"; pool: Address; sender: Address; to: Address; amount0: bigint; amount1: bigint }
  | { type: "v2_sync"; pool: Address; reserve0: bigint; reserve1: bigint }
  | { type: "v3_mint"; pool: Address; owner: Address; amount0: bigint; amount1: bigint }
  | { type: "v3_burn"; pool: Address; owner: Address; amount0: bigint; amount1: bigint }
  | { type: "pair_created"; factory: Address; token0: Address; token1: Address; pool: Address }
  | { type: "pool_created"; factory: Address; token0: Address; token1: Address; fee: number; pool: Address }
  | { type: "ownership_transferred"; contract: Address; previousOwner: Address; newOwner: Address };

export interface LogMeta {
  chainId: number;
  blockNumber: bigint;
  blockHash: Hash;
  txHash: Hash;
  logIndex: number;
}

/** Topic0 signatures for every event RADAR decodes. */
export const TOPICS = {
  transfer: "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
  v2Swap: "0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822",
  v3Swap: "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67",
  v2Mint: "0x4c209b5fc8ad50758f13e2e1088ba56a560dff690a1c6fef26394f4c03821c4f",
  v2Burn: "0xdccd412f0b1252819cb1fd330b93224ca42612892bb3f4f789976e6d81936496",
  v2Sync: "0x1c411e9a96e071241c2f21f7726b17ae89e3cab4c78be50e062b03a9fffbbad1",
  v3Mint: "0x7a53080ba414158be7ec69b987b5fb7d07dee101fe85488f0853ae16239d0bde",
  v3Burn: "0x0c396cd989a39f4459b5fa1aed6a9a8dcdbc45908acfd67e028cd568da98982c",
  pairCreated: "0x0d3648bd0f6ba80134a33ba9275ac585d9d315f0ad8355cddefde31afa28d0e9",
  poolCreated: "0x783cca1c0412dd0d695e784568c96da2e9c22ff989357a2e8b1d9b2b4e6b7118",
  ownershipTransferred: "0x8be0079c531659141344cd1fd0a4f28419497f9722a3daafe3b4186f6b6457e0",
} as const satisfies Record<string, Hex>;

const abis = [...erc20Abi, ...v2PairAbi, ...v3PoolAbi, ...v2FactoryAbi, ...v3FactoryAbi, ...ownableAbi];

/**
 * Decode a raw log into a normalized RADAR event. Returns null for unsupported
 * or malformed logs (e.g. ERC-721 Transfer, which has 4 topics).
 */
export function decodeLog(log: Pick<Log, "address" | "topics" | "data">): DecodedEvent | null {
  const t0 = log.topics[0];
  if (!t0) return null;
  const emitter = getAddress(log.address);
  try {
    if (t0 === TOPICS.transfer) {
      if (log.topics.length !== 3) return null; // ERC-721 indexes tokenId as a 4th topic
      const d = decodeEventLog({ abi: erc20Abi, eventName: "Transfer", topics: log.topics as [Hex, ...Hex[]], data: log.data });
      return { type: "transfer", token: emitter, from: getAddress(d.args.from), to: getAddress(d.args.to), value: d.args.value };
    }
    const d = decodeEventLog({ abi: abis, topics: log.topics as [Hex, ...Hex[]], data: log.data, strict: true });
    const a = d.args as Record<string, unknown>;
    switch (t0) {
      case TOPICS.v2Swap:
        return { type: "v2_swap", pool: emitter, sender: a.sender as Address, to: a.to as Address, amount0In: a.amount0In as bigint, amount1In: a.amount1In as bigint, amount0Out: a.amount0Out as bigint, amount1Out: a.amount1Out as bigint };
      case TOPICS.v3Swap:
        return { type: "v3_swap", pool: emitter, sender: a.sender as Address, recipient: a.recipient as Address, amount0: a.amount0 as bigint, amount1: a.amount1 as bigint, sqrtPriceX96: a.sqrtPriceX96 as bigint, tick: Number(a.tick) };
      case TOPICS.v2Mint:
        return { type: "v2_mint", pool: emitter, sender: a.sender as Address, amount0: a.amount0 as bigint, amount1: a.amount1 as bigint };
      case TOPICS.v2Burn:
        return { type: "v2_burn", pool: emitter, sender: a.sender as Address, to: a.to as Address, amount0: a.amount0 as bigint, amount1: a.amount1 as bigint };
      case TOPICS.v2Sync:
        return { type: "v2_sync", pool: emitter, reserve0: a.reserve0 as bigint, reserve1: a.reserve1 as bigint };
      case TOPICS.v3Mint:
        return { type: "v3_mint", pool: emitter, owner: a.owner as Address, amount0: a.amount0 as bigint, amount1: a.amount1 as bigint };
      case TOPICS.v3Burn:
        return { type: "v3_burn", pool: emitter, owner: a.owner as Address, amount0: a.amount0 as bigint, amount1: a.amount1 as bigint };
      case TOPICS.pairCreated:
        return { type: "pair_created", factory: emitter, token0: a.token0 as Address, token1: a.token1 as Address, pool: a.pair as Address };
      case TOPICS.poolCreated:
        return { type: "pool_created", factory: emitter, token0: a.token0 as Address, token1: a.token1 as Address, fee: Number(a.fee), pool: a.pool as Address };
      case TOPICS.ownershipTransferred:
        return { type: "ownership_transferred", contract: emitter, previousOwner: a.previousOwner as Address, newOwner: a.newOwner as Address };
    }
  } catch {
    return null;
  }
  return null;
}

/** Stable natural key for idempotent ingestion. */
export const eventKey = (m: Pick<LogMeta, "chainId" | "txHash" | "logIndex">) => `${m.chainId}:${m.txHash.toLowerCase()}:${m.logIndex}`;
