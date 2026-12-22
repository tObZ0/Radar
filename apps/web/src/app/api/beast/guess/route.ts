import { z } from "zod";
import { MOODS } from "@/lib/beast/life";
import { ok, parseBody, route } from "@/lib/server/api";
import { placeGuess } from "@/lib/server/beast";

const body = z.object({ height: z.number().int().positive(), mood: z.enum(MOODS) });

/** POST /api/beast/guess — call the next block. */
export const POST = route({ rpm: 20 }, async ({ req }) => {
  const { height, mood } = await parseBody(req, body);
  return ok(await placeGuess(height, mood));
});
