import { z } from "zod";
import { latestEtchings } from "@rune/intel";
import { query, route } from "@/lib/server/api";

export const GET = route({ maxAge: 5 }, async ({ req }) => {
  const q = query(req, z.object({
    limit: z.coerce.number().int().min(1).max(100).default(40),
    before: z.string().regex(/^\d+:\d+$/).optional(),
    q: z.string().max(40).optional(),
    mintable: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  }));
  return latestEtchings(q);
});
