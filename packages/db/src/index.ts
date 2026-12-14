import { PrismaClient, Prisma } from "@prisma/client";

export * from "@prisma/client";

const g = globalThis as unknown as { __runePrisma?: { client: PrismaClient; ns: typeof Prisma } };

/**
 * Shared client (one per process; reused across hot reloads in dev). The cached
 * client is only reused when it was created by this same Prisma module instance:
 * Next.js dev can load the module in more than one bundle layer, and a client
 * from another layer would not recognise this layer's `Prisma.sql` fragments.
 */
export const prisma: PrismaClient = g.__runePrisma?.ns === Prisma ? g.__runePrisma.client : new PrismaClient({ log: ["warn", "error"] });
if (process.env.NODE_ENV !== "production") g.__runePrisma = { client: prisma, ns: Prisma };

/** Decimal/bigint helpers for NUMERIC(40,0) columns. */
export const dec = (v: bigint | number | string) => new Prisma.Decimal(v.toString());
export const big = (d: Prisma.Decimal | string | number | bigint | null | undefined): bigint =>
  d === null || d === undefined ? 0n : BigInt(typeof d === "object" ? d.toFixed(0) : d.toString());
