import { z } from "zod";
import { largestTransfers, netFlows, resolveRune, smartMoney } from "@rune/intel";
import { query, route } from "@/lib/server/api";
import { cached } from "@/lib/server/cache";

export const GET = route({ maxAge: 30, rpm: 60 }, async ({ req }) => {
  const q = query(req, z.object({ hours: z.coerce.number().int().min(1).max(720).default(24), rune: z.string().max(80).optional() }));
  const runeId = q.rune ? (await resolveRune(q.rune)).id : undefined;
  return cached(`sm:${q.hours}:${runeId ?? ""}`, 30_000, async () => {
    const [early, accumulating, distributing, whales] = await Promise.all([
      smartMoney({ limit: 25 }),
      netFlows({ runeId, hours: q.hours, limit: 20, direction: "in" }),
      netFlows({ runeId, hours: q.hours, limit: 20, direction: "out" }),
      largestTransfers({ runeId, hours: q.hours, limit: 20, minShare: 0.001, minHolders: runeId ? 0 : 10 }),
    ]);
    return { hours: q.hours, runeId: runeId ?? null, early, accumulating, distributing, whales };
  });
});
