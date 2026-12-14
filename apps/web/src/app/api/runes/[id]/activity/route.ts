import { z } from "zod";
import { runeActivity } from "@rune/intel";
import { query, route } from "@/lib/server/api";

export const GET = route<{ id: string }>({ maxAge: 5 }, async ({ req, params }) => {
  const q = query(req, z.object({ kind: z.enum(["transfer", "mint", "etch", "burn"]).optional(), limit: z.coerce.number().int().min(1).max(100).default(30), before: z.coerce.number().int().positive().optional() }));
  return runeActivity(decodeURIComponent(params.id), q);
});
