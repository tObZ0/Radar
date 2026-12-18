import { z } from "zod";
import { route, query } from "@/lib/server/http";
import { listInscriptions } from "@/lib/server/queries";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req }) => {
  const q = query(req, z.object({ q: z.string().max(100).optional(), type: z.string().max(80).optional(), protocol: z.string().max(30).optional(), height: z.coerce.number().int().optional(), minBytes: z.coerce.number().int().optional(), limit: z.coerce.number().int().min(1).max(100).optional(), beforeHeight: z.coerce.number().int().optional(), beforeId: z.string().max(80).optional() }));
  return listInscriptions(q);
});
