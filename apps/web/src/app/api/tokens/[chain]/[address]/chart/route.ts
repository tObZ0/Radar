import { z } from "zod";
import { prisma } from "@radar/db";
import { ok, route } from "@/lib/server/api";
import { addressParam, chainParam } from "@/lib/server/validators";
import { buildCandles } from "@/lib/server/candles";

export const dynamic = "force-dynamic";
const params = z.object({ chain: chainParam, address: addressParam });
const q = z.object({ interval: z.enum(["5m", "15m", "1h", "4h", "1d"]).default("15m") });
const SEC = { "5m": 300, "15m": 900, "1h": 3600, "4h": 14_400, "1d": 86_400 } as const;

/**
 * GET /api/tokens/:chain/:address/chart — OHLC candles built from indexed swap
 * events in the token's most active indexed pool. Empty when the pool is not indexed.
 */
export const GET = route<{ chain: string; address: string }>({ rpm: 60 }, async ({ params: p, req }) => {
  const { chain, address } = params.parse(p);
  const { interval } = q.parse(Object.fromEntries(req.nextUrl.searchParams));
  const a = address.toLowerCase();
  const pools = await prisma.pool.findMany({ where: { chainId: chain.id, OR: [{ token0: a }, { token1: a }] }, include: { _count: { select: { events: true } } } });
  const pool = pools.sort((x, y) => y._count.events - x._count.events)[0];
  if (!pool || pool._count.events === 0) return ok({ pool: null, candles: [], volume: [] }, { reason: "No indexed swaps for this token yet" });
  const other = pool.token0 === a ? pool.token1 : pool.token0;
  const [base, quote] = await Promise.all([
    prisma.token.findUnique({ where: { chainId_address: { chainId: chain.id, address: a } } }),
    prisma.token.findUnique({ where: { chainId_address: { chainId: chain.id, address: other } } }),
  ]);
  if (!base || !quote) return ok({ pool: pool.address, candles: [], volume: [] }, { reason: "Token decimals not indexed yet" });
  const swaps = await prisma.poolEvent.findMany({ where: { poolId: pool.id, type: "SWAP" }, orderBy: [{ blockNumber: "asc" }, { logIndex: "asc" }], take: 5000 });
  const series = buildCandles(
    swaps.map((s) => ({ ts: Math.floor(s.timestamp.getTime() / 1000), a0: BigInt(s.amount0.toFixed()), a1: BigInt(s.amount1.toFixed()), usd: s.amountUsd })),
    { baseIs0: pool.token0 === a, baseDecimals: base.decimals, quoteDecimals: quote.decimals, bucketSec: SEC[interval] },
  );
  return ok({ pool: pool.address, quoteSymbol: quote.symbol, quoteAddress: other, ...series }, { source: "Indexed swap events", interval });
});
