import { ok, route } from "@/lib/server/api";
import { beastLife } from "@/lib/server/beast";

export const dynamic = "force-dynamic";

/** GET /api/beast — the beast's recent steps, derived from the latest Bitcoin mainnet blocks. Works without a database. */
export const GET = route({ rpm: 60 }, async () => ok(await beastLife(), { source: "mempool.space" }));
