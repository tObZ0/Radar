import { z } from "zod";
import { getClient, replayToken } from "@radar/core";
import { ok, parseQuery, route } from "@/lib/server/api";
import { cached } from "@/lib/server/cache";
import { addressParam, chainParam } from "@/lib/server/validators";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const params = z.object({ chain: chainParam, address: addressParam });
const block = z
  .string()
  .regex(/^\d{1,12}$/, "Block must be a non-negative integer")
  .transform((s) => BigInt(s))
  .optional();
const query = z.object({
  window: z.enum(["1", "6", "24", "72"]).default("24"),
  anchor: z.enum(["deploy", "latest"]).default("deploy"),
  from: block,
  to: block,
});

/**
 * GET /api/replay/:chain/:address?window=24&anchor=deploy[&from=&to=]
 * Block-by-block replay of a token's life from raw logs: pool state, holders,
 * key moments and a pattern verdict. See packages/core/src/replay.ts.
 */
export const GET = route<{ chain: string; address: string }>({ rpm: 10 }, async ({ req, params: p }) => {
  const { chain, address } = params.parse(p);
  const q = parseQuery(req, query);
  const key = `replay:${chain.id}:${address}:${q.window}:${q.anchor}:${q.from ?? ""}:${q.to ?? ""}`;
  const report = await cached(key, 120_000, () =>
    replayToken(chain, getClient(chain, { timeoutMs: 15_000 }), address, {
      windowHours: Number(q.window),
      anchor: q.anchor,
      fromBlock: q.from,
      toBlock: q.to,
    }),
  );
  return ok(report, { generatedAt: report.generatedAt, source: report.sources });
});
