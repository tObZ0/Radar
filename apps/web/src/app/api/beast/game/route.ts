import { ok, route } from "@/lib/server/api";
import { getGame } from "@/lib/server/beast";

export const dynamic = "force-dynamic";

/** GET /api/beast/game — the shared guessing game, plus this visitor's own standing. */
export const GET = route({ rpm: 60 }, async () => ok(await getGame(), undefined, { "cache-control": "private, no-store" }));
