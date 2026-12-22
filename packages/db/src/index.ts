import { PrismaClient, Prisma } from "@prisma/client";

export * from "@prisma/client";

const g = globalThis as unknown as { __radarPrisma?: PrismaClient };

/** Shared Prisma client (reused across hot reloads in dev). */
export const prisma: PrismaClient =
  g.__radarPrisma ?? new PrismaClient({ log: process.env.PRISMA_LOG === "1" ? ["query", "warn", "error"] : ["warn", "error"] });
if (process.env.NODE_ENV !== "production") g.__radarPrisma = prisma;

export const lower = (a: string) => a.toLowerCase();
export const dec = (v: bigint | string | number) => new Prisma.Decimal(v.toString());

export * from "./ingest";
export * from "./checkpoints";
export * from "./beast";
