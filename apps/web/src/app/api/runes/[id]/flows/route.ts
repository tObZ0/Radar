import { z } from "zod";
import { distributionChange, largestTransfers, netFlows, resolveRune } from "@rune/intel";
import { query, route } from "@/lib/server/api";

/** Accumulation, distribution and whale movements for one rune. */
export const GET = route<{ id: string }>({ maxAge: 15 }, async ({ req, params }) => {
  const { hours } = query(req, z.object({ hours: z.coerce.number().int().min(1).max(720).default(24) }));
  const r = await resolveRune(decodeURIComponent(params.id));
  const [accumulating, distributing, whales, change] = await Promise.all([
    netFlows({ runeId: r.id, hours, limit: 15, direction: "in" }),
    netFlows({ runeId: r.id, hours, limit: 15, direction: "out" }),
    largestTransfers({ runeId: r.id, hours, limit: 15 }),
    distributionChange(r.id, hours),
  ]);
  return { hours, accumulating, distributing, whales, change };
});
