import { PrismaClient, Prisma } from "../generated/client/index.js";

export * from "../generated/client/index.js";

const g = globalThis as unknown as { __scribePrisma?: PrismaClient };

export const prisma: PrismaClient =
  g.__scribePrisma ?? new PrismaClient({ datasourceUrl: process.env.SCRIBE_DATABASE_URL || process.env.DATABASE_URL, log: process.env.PRISMA_LOG === "1" ? ["query", "warn", "error"] : ["warn", "error"] });
if (process.env.NODE_ENV !== "production") g.__scribePrisma = prisma;

export const dec = (v: bigint | string | number) => new Prisma.Decimal(v.toString());

export * from "./ingest";
export * from "./runtime";
