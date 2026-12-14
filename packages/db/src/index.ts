import { PrismaClient, Prisma } from "@prisma/client";

export * from "@prisma/client";

const g = globalThis as unknown as { __runePrisma?: PrismaClient };

/** Shared client (one per process; reused across hot reloads in dev). */
export const prisma: PrismaClient = g.__runePrisma ?? new PrismaClient({ log: ["warn", "error"] });
if (process.env.NODE_ENV !== "production") g.__runePrisma = prisma;

/** Decimal/bigint helpers for NUMERIC(40,0) columns. */
export const dec = (v: bigint | number | string) => new Prisma.Decimal(v.toString());
export const big = (d: Prisma.Decimal | string | number | bigint | null | undefined): bigint =>
  d === null || d === undefined ? 0n : BigInt(typeof d === "object" ? d.toFixed(0) : d.toString());
