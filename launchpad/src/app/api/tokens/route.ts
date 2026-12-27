import { z } from "zod";
import { syncChain } from "@/server/chain";
import { ensureDemo } from "@/server/demo";
import { route } from "@/server/http";
import { FILTERS, listTokens, SORTS } from "@/server/queries";

const Query = z.object({
  q: z.string().max(80).optional(), filter: z.enum(FILTERS).default("all"), sort: z.enum(SORTS).default("newest"),
  limit: z.coerce.number().int().min(1).max(60).default(24), offset: z.coerce.number().int().min(0).max(100_000).default(0),
});
export const GET = route(async (req) => {
  const o = Query.parse(Object.fromEntries(req.nextUrl.searchParams));
  await ensureDemo(); await syncChain();
  return listTokens(o);
});
