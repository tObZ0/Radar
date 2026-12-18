import { z } from "zod";
import { route, query } from "@/lib/server/http";
import { listRunes } from "@/lib/server/queries";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req }) => {
  const q = query(req, z.object({ q: z.string().max(60).optional(), sort: z.enum(["recent", "mints", "activity", "name"]).optional(), filter: z.enum(["all", "open", "closed", "observed"]).optional(), limit: z.coerce.number().int().min(1).max(100).optional(), offset: z.coerce.number().int().min(0).optional() }));
  return listRunes(q);
});
