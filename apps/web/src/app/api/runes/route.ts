import { z } from "zod";
import { listRunes, RUNE_SORTS } from "@rune/intel";
import { query, route } from "@/lib/server/api";
import { cached } from "@/lib/server/cache";

const bool = z.enum(["true", "false"]).transform((v) => v === "true").optional();
const Q = z.object({
  sort: z.enum(RUNE_SORTS).default("recent"),
  q: z.string().max(60).optional(),
  mintable: bool,
  complete: bool,
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export const GET = route({ maxAge: 10 }, async ({ req }) => {
  const p = query(req, Q);
  return cached(`runes:${JSON.stringify(p)}`, 10_000, () => listRunes(p));
});
