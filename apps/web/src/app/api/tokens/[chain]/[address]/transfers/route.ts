import { z } from "zod";
import { getClient, recentTokenTransfers } from "@radar/core";
import { ok, route } from "@/lib/server/api";
import { cached } from "@/lib/server/cache";
import { addressParam, chainParam } from "@/lib/server/validators";

export const dynamic = "force-dynamic";
const params = z.object({ chain: chainParam, address: addressParam });
const q = z.object({ blocks: z.coerce.number().int().min(10).max(20_000).optional() });

/** GET /api/tokens/:chain/:address/transfers — Transfer logs over a recent block window, read via eth_getLogs. */
export const GET = route<{ chain: string; address: string }>({ rpm: 30 }, async ({ params: p, req }) => {
  const { chain, address } = params.parse(p);
  const { blocks } = q.parse(Object.fromEntries(req.nextUrl.searchParams));
  const window = blocks ?? Math.min(chain.logBlockRange * 2, Math.round(600_000 / chain.avgBlockTimeMs)); // ≈10 min default
  const r = await cached(`transfers:${chain.id}:${address}:${window}`, 15_000, () => recentTokenTransfers(getClient(chain), chain, address, window));
  return ok(
    {
      fromBlock: r.fromBlock.toString(),
      toBlock: r.toBlock.toString(),
      transfers: r.events.slice(0, 100).map((e) => ({
        txHash: e.txHash,
        logIndex: e.logIndex,
        blockNumber: e.blockNumber.toString(),
        ...(e.event.type === "transfer" ? { from: e.event.from, to: e.event.to, value: e.event.value.toString() } : {}),
      })),
      total: r.events.length,
    },
    { source: `${chain.name} RPC eth_getLogs` },
  );
});
