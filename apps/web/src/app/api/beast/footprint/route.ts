import { ok, route } from "@/lib/server/api";
import { leaveFootprint } from "@/lib/server/beast";

/** POST /api/beast/footprint — leave this visitor's one footprint on the current block. */
export const POST = route({ rpm: 10 }, async () => ok(await leaveFootprint()));
