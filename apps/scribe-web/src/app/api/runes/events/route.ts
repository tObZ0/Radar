import { z } from "zod";
import { route, query } from "@/lib/server/http";
import { runeEvents } from "@/lib/server/queries";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req }) => {
  const q = query(req, z.object({ kind: z.enum(["ETCHING", "MINT", "TRANSFER", "BURN", "CENOTAPH"]).optional(), runeId: z.string().regex(/^\d+:\d+$/).optional(), limit: z.coerce.number().int().min(1).max(200).optional(), beforeHeight: z.coerce.number().int().optional() }));
  return { events: await runeEvents(q) };
});
