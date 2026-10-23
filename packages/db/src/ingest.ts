import { Prisma, type PrismaClient, type PoolEventType, type DexKind } from "@prisma/client";

const lower = (a: string) => a.toLowerCase();
const D = (v: bigint | string) => new Prisma.Decimal(v.toString());

export interface PoolInput {
  chainId: number;
  address: string;
  dexId: string;
  kind: DexKind;
  token0: string;
  token1: string;
  fee?: number | null;
  createdBlock?: bigint;
  createdTx?: string;
  createdAt?: Date;
}

/** Upsert a pool by (chainId, address). Never overwrites creation metadata once set. */
export async function upsertPool(db: PrismaClient, p: PoolInput) {
  return db.pool.upsert({
    where: { chainId_address: { chainId: p.chainId, address: lower(p.address) } },
    create: {
      chainId: p.chainId,
      address: lower(p.address),
      dexId: p.dexId,
      kind: p.kind,
      token0: lower(p.token0),
      token1: lower(p.token1),
      fee: p.fee ?? null,
      createdBlock: p.createdBlock,
      createdTx: p.createdTx,
      createdAt: p.createdAt,
    },
    update: {},
  });
}

export interface PoolEventInput {
  chainId: number;
  poolId: string;
  type: PoolEventType;
  txHash: string;
  logIndex: number;
  blockNumber: bigint;
  blockHash: string;
  timestamp: Date;
  sender?: string | null;
  recipient?: string | null;
  amount0: bigint;
  amount1: bigint;
  amountUsd?: number | null;
}

/** Idempotent bulk insert: duplicates (same chain/tx/logIndex) are skipped. Returns inserted count. */
export async function insertPoolEvents(db: PrismaClient, events: PoolEventInput[]): Promise<number> {
  if (!events.length) return 0;
  const r = await db.poolEvent.createMany({
    data: events.map((e) => ({
      ...e,
      txHash: lower(e.txHash),
      blockHash: lower(e.blockHash),
      sender: e.sender ? lower(e.sender) : null,
      recipient: e.recipient ? lower(e.recipient) : null,
      amount0: D(e.amount0),
      amount1: D(e.amount1),
    })),
    skipDuplicates: true,
  });
  return r.count;
}

export interface TransferInput {
  chainId: number;
  txHash: string;
  logIndex: number;
  blockNumber: bigint;
  blockHash: string;
  timestamp: Date;
  token: string;
  from: string;
  to: string;
  value: bigint;
  valueUsd?: number | null;
}

export async function insertTransfers(db: PrismaClient, rows: TransferInput[]): Promise<number> {
  if (!rows.length) return 0;
  const r = await db.tokenTransfer.createMany({
    data: rows.map((t) => ({ ...t, txHash: lower(t.txHash), blockHash: lower(t.blockHash), token: lower(t.token), from: lower(t.from), to: lower(t.to), value: D(t.value) })),
    skipDuplicates: true,
  });
  return r.count;
}

export interface BlockInput {
  chainId: number;
  number: bigint;
  hash: string;
  parentHash: string;
  timestamp: Date;
}

export async function recordBlocks(db: PrismaClient, blocks: BlockInput[]) {
  if (!blocks.length) return;
  await db.indexedBlock.createMany({ data: blocks.map((b) => ({ ...b, hash: lower(b.hash), parentHash: lower(b.parentHash) })), skipDuplicates: true });
}

/**
 * Remove everything at or above `fromBlock` for a chain (reorg rollback).
 * Runs in one transaction so readers never see a half-rolled-back state.
 */
export async function rollbackFrom(db: PrismaClient, chainId: number, fromBlock: bigint) {
  return db.$transaction([
    db.poolEvent.deleteMany({ where: { chainId, blockNumber: { gte: fromBlock } } }),
    db.tokenTransfer.deleteMany({ where: { chainId, blockNumber: { gte: fromBlock } } }),
    db.transaction.deleteMany({ where: { chainId, blockNumber: { gte: fromBlock } } }),
    db.indexedBlock.deleteMany({ where: { chainId, number: { gte: fromBlock } } }),
    db.indexerCheckpoint.updateMany({ where: { chainId, lastBlock: { gte: fromBlock } }, data: { lastBlock: fromBlock - 1n, lastHash: null } }),
  ]);
}

export async function upsertToken(
  db: PrismaClient,
  t: { chainId: number; address: string; name: string | null; symbol: string | null; decimals: number; totalSupply: string; deployer?: string; creationTx?: string; firstSeenBlock?: bigint; verified?: boolean | null },
) {
  const data = { name: t.name, symbol: t.symbol, decimals: t.decimals, totalSupply: D(t.totalSupply), verified: t.verified ?? undefined };
  return db.token.upsert({
    where: { chainId_address: { chainId: t.chainId, address: lower(t.address) } },
    create: { chainId: t.chainId, address: lower(t.address), ...data, deployer: t.deployer ? lower(t.deployer) : undefined, creationTx: t.creationTx, firstSeenBlock: t.firstSeenBlock },
    update: data,
  });
}
