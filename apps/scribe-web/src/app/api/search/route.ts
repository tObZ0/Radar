import { z } from "zod";
import { route, query } from "@/lib/server/http";
import { search } from "@/lib/server/queries";

export const dynamic = "force-dynamic";
export const GET = route(async ({ req }) => {
  const { q } = query(req, z.object({ q: z.string().max(120).default("") }));
  return { results: await search(q) };
}, { limit: { key: "search", max: 90, windowSec: 60 } });
