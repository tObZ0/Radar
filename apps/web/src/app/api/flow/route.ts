import { z } from "zod";
import { flowGraph } from "@rune/intel";
import { query, route } from "@/lib/server/api";

export const GET = route({ maxAge: 30, rpm: 40 }, async ({ req }) => {
  const q = query(req, z.object({
    rune: z.string().max(80).optional(),
    address: z.string().max(100).optional(),
    hours: z.coerce.number().int().min(1).max(720).default(24),
    minShare: z.coerce.number().min(0).max(1).default(0),
    maxEdges: z.coerce.number().int().min(5).max(300).default(120),
  }));
  return flowGraph({ runeId: q.rune, address: q.address, hours: q.hours, minShare: q.minShare, maxEdges: q.maxEdges });
});
