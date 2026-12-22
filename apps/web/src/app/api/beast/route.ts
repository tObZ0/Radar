import { BASELINE, TRAIL, live } from "@/lib/beast/life";
import { ok, route } from "@/lib/server/api";
import { latestBlocks } from "@/lib/server/bitcoin";

export const dynamic = "force-dynamic";

/** GET /api/beast — the beast's recent steps, derived from the latest Bitcoin mainnet blocks. */
export const GET = route({ rpm: 60 }, async () => ok(live(await latestBlocks(BASELINE + TRAIL)), { source: "mempool.space" }));
