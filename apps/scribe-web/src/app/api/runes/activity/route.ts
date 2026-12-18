import { z } from "zod";
import { route, query } from "@/lib/server/http";
import { runeActivity } from "@/lib/server/queries";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req }) => {
  const q = query(req, z.object({ window: z.coerce.number().int().min(1).max(144).default(12), limit: z.coerce.number().int().min(1).max(50).default(10) }));
  return runeActivity(q.window, q.limit);
});
