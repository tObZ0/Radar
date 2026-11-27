import { z } from "zod";
import { fetchChainPulse, getClient } from "@radar/core";
import { ok, parseQuery, route } from "@/lib/server/api";
import { cached } from "@/lib/server/cache";
import { chainParam } from "@/lib/server/validators";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
const params = z.object({ chain: chainParam });
const q = z.object({ blocks: z.coerce.number().int().min(2).max(200).default(60) });

/**
 * GET /api/pulse/:chain?blocks=60 — live activity snapshot from the latest blocks,
 * read over JSON-RPC: throughput, gas, base fee, deployments and the most-called
 * contracts. Cached for 5 seconds so many viewers share one sample.
 */
export const GET = route<{ chain: string }>({ rpm: 30 }, async ({ req, params: p }) => {
  const { chain } = params.parse(p);
  const { blocks } = parseQuery(req, q);
  const data = await cached(`pulse:${chain.id}:${blocks}`, 5_000, () => fetchChainPulse(chain, getClient(chain), { blocks }));
  return ok(data, { source: "json-rpc", generatedAt: data.generatedAt });
});
