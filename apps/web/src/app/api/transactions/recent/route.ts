import { z } from "zod";
import { formatUnits } from "viem";
import { getClient } from "@radar/core";
import { ok, parseQuery, route } from "@/lib/server/api";
import { cached } from "@/lib/server/cache";
import { chainParam } from "@/lib/server/validators";

export const dynamic = "force-dynamic";
const q = z.object({ chain: chainParam, block: z.coerce.number().int().nonnegative().optional() });

/** GET /api/transactions/recent?chain= — transactions in the latest (or given) block, straight from RPC. */
export const GET = route({ rpm: 60 }, async ({ req }) => {
  const { chain, block } = parseQuery(req, q);
  const client = getClient(chain);
  const data = await cached(`recent:${chain.id}:${block ?? "latest"}`, 5_000, async () => {
    const b = await client.getBlock({ ...(block != null ? { blockNumber: BigInt(block) } : { blockTag: "latest" }), includeTransactions: true });
    return {
      blockNumber: b.number.toString(),
      blockHash: b.hash,
      timestamp: Number(b.timestamp),
      txCount: b.transactions.length,
      gasUsed: b.gasUsed.toString(),
      transactions: b.transactions.slice(0, 100).map((t) => ({ hash: t.hash, from: t.from, to: t.to, value: formatUnits(t.value, chain.nativeCurrency.decimals), methodId: t.input.length >= 10 ? t.input.slice(0, 10) : null })),
    };
  });
  return ok(data, { source: `${chain.name} RPC eth_getBlockByNumber` });
});
