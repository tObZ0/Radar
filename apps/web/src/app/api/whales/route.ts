import { z } from "zod";
import { getChain } from "@radar/chains";
import { prisma } from "@radar/db";
import { ok, parseQuery, route } from "@/lib/server/api";
import { withTokens } from "@/lib/server/pools";

export const dynamic = "force-dynamic";
const addr = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const q = z.object({
  chain: z.string().optional(),
  minUsd: z.coerce.number().nonnegative().default(50_000),
  token: addr.optional(),
  kind: z.enum(["all", "swap", "transfer", "native"]).default("all"),
  wallet: addr.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.coerce.number().int().optional(), // unix ms cursor
});

/**
 * GET /api/whales — large indexed movements: DEX swaps, ERC-20 transfers and
 * native transfers whose USD value (from a stable or wrapped-native leg) ≥ minUsd.
 * Movements without a reliable USD value are not ranked here.
 */
export const GET = route({ rpm: 60 }, async ({ req }) => {
  const f = parseQuery(req, q);
  const chain = f.chain ? getChain(f.chain) : undefined;
  const chainWhere = chain ? { chainId: chain.id } : {};
  const before = f.before ? { lt: new Date(f.before) } : undefined;
  const t = f.token?.toLowerCase();
  const w = f.wallet?.toLowerCase();
  const [swaps, transfers, natives] = await Promise.all([
    f.kind === "all" || f.kind === "swap"
      ? prisma.poolEvent.findMany({
          where: { ...chainWhere, type: "SWAP", amountUsd: { gte: f.minUsd }, ...(before ? { timestamp: before } : {}), ...(t ? { pool: { OR: [{ token0: t }, { token1: t }] } } : {}), ...(w ? { OR: [{ sender: w }, { recipient: w }] } : {}) },
          orderBy: { timestamp: "desc" },
          take: f.limit,
          include: { pool: true },
        })
      : [],
    f.kind === "all" || f.kind === "transfer"
      ? prisma.tokenTransfer.findMany({
          where: { ...chainWhere, valueUsd: { gte: f.minUsd }, ...(before ? { timestamp: before } : {}), ...(t ? { token: t } : {}), ...(w ? { OR: [{ from: w }, { to: w }] } : {}) },
          orderBy: { timestamp: "desc" },
          take: f.limit,
        })
      : [],
    (f.kind === "all" || f.kind === "native") && !t
      ? prisma.transaction.findMany({
          where: { ...chainWhere, valueUsd: { gte: f.minUsd }, ...(before ? { timestamp: before } : {}), ...(w ? { OR: [{ from: w }, { to: w }] } : {}) },
          orderBy: { timestamp: "desc" },
          take: f.limit,
        })
      : [],
  ]);
  const swapPools = await withTokens(swaps.map((s) => s.pool));
  const tokenAddrs = [...new Set(transfers.map((x) => `${x.chainId}:${x.token}`))];
  const tokens = tokenAddrs.length ? await prisma.token.findMany({ where: { OR: tokenAddrs.map((k) => ({ chainId: Number(k.split(":")[0]), address: k.split(":")[1]! })) } }) : [];
  const tm = new Map(tokens.map((x) => [`${x.chainId}:${x.address}`, x]));
  const items = [
    ...swaps.map((s, i) => ({ kind: "swap" as const, id: s.id, chainId: s.chainId, txHash: s.txHash, timestamp: s.timestamp, usd: s.amountUsd, from: s.sender, to: s.recipient, pool: swapPools[i], amount0: s.amount0, amount1: s.amount1, blockNumber: s.blockNumber })),
    ...transfers.map((x) => ({ kind: "transfer" as const, id: x.id, chainId: x.chainId, txHash: x.txHash, timestamp: x.timestamp, usd: x.valueUsd, from: x.from, to: x.to, token: tm.get(`${x.chainId}:${x.token}`) ?? { address: x.token }, value: x.value, blockNumber: x.blockNumber })),
    ...natives.map((x) => ({ kind: "native" as const, id: x.hash, chainId: x.chainId, txHash: x.hash, timestamp: x.timestamp, usd: x.valueUsd, from: x.from, to: x.to, value: x.value, blockNumber: x.blockNumber })),
  ]
    .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
    .slice(0, f.limit);
  return ok(items, { cursor: items.length === f.limit ? String(items.at(-1)!.timestamp.getTime()) : null, source: "RADAR indexer" });
});
