import { z } from "zod";
import { fetchJson } from "@radar/core";
import { ok, route } from "@/lib/server/api";
import { cached } from "@/lib/server/cache";

export const dynamic = "force-dynamic";

/** GET /api/bitcoin/tip — current Bitcoin mainnet block height, used for the rune name unlock schedule. */
export const GET = route({ rpm: 60 }, async () => {
  const height = await cached("btc-tip", 30_000, async () =>
    z.number().int().positive().parse(await fetchJson<unknown>("https://mempool.space/api/blocks/tip/height", { provider: "mempool.space", timeoutMs: 5_000, retries: 1 })),
  );
  return ok({ height }, { source: "mempool.space" });
});
