import { z } from "zod";
import { activitySeries, resolveRune } from "@rune/intel";
import { query, route } from "@/lib/server/api";

export const GET = route<{ id: string }>({ maxAge: 30 }, async ({ req, params }) => {
  const q = query(req, z.object({ bucket: z.enum(["hour", "day"]).default("hour"), points: z.coerce.number().int().min(2).max(180).default(48) }));
  const r = await resolveRune(decodeURIComponent(params.id));
  return activitySeries({ runeId: r.id, ...q });
});
