import { z } from "zod";
import { runeHolders } from "@rune/intel";
import { query, route } from "@/lib/server/api";

export const GET = route<{ id: string }>({ maxAge: 10 }, async ({ req, params }) => {
  const q = query(req, z.object({ limit: z.coerce.number().int().min(1).max(200).default(50), offset: z.coerce.number().int().min(0).max(1_000_000).default(0) }));
  return runeHolders(decodeURIComponent(params.id), q.limit, q.offset);
});
