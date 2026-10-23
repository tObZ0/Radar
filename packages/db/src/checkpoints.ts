import type { PrismaClient } from "@prisma/client";

export async function getCheckpoint(db: PrismaClient, chainId: number, stream: string) {
  return db.indexerCheckpoint.findUnique({ where: { chainId_stream: { chainId, stream } } });
}

export async function setCheckpoint(db: PrismaClient, chainId: number, stream: string, lastBlock: bigint, lastHash?: string, lastError?: string | null) {
  await db.indexerCheckpoint.upsert({
    where: { chainId_stream: { chainId, stream } },
    create: { chainId, stream, lastBlock, lastHash, lastError: lastError ?? null },
    update: { lastBlock, lastHash, lastError: lastError ?? null },
  });
}

export async function recordCheckpointError(db: PrismaClient, chainId: number, stream: string, error: string) {
  await db.indexerCheckpoint.updateMany({ where: { chainId, stream }, data: { lastError: error.slice(0, 500) } });
}

export async function heartbeat(db: PrismaClient, name: string, info: Record<string, unknown>) {
  await db.workerHeartbeat.upsert({
    where: { name },
    create: { name, lastBeat: new Date(), info: info as object },
    update: { lastBeat: new Date(), info: info as object },
  });
}
