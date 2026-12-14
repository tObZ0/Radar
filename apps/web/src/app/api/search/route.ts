import { z } from "zod";
import { search } from "@rune/intel";
import { query, route } from "@/lib/server/api";

export const GET = route({ rpm: 180 }, async ({ req }) => {
  const { q } = query(req, z.object({ q: z.string().max(120).default("") }));
  return { results: await search(q) };
});
