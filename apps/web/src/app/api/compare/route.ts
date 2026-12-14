import { z } from "zod";
import { compareRunes } from "@rune/intel";
import { query, route } from "@/lib/server/api";

export const GET = route({ maxAge: 30 }, async ({ req }) => {
  const q = query(req, z.object({ a: z.string().min(1).max(80), b: z.string().min(1).max(80) }));
  return { runes: await compareRunes(q.a, q.b) };
});
