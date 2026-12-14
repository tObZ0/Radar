import { z } from "zod";
import { walletActivity } from "@rune/intel";
import { query, route } from "@/lib/server/api";

export const GET = route<{ address: string }>({ maxAge: 5 }, async ({ req, params }) => {
  const q = query(req, z.object({ limit: z.coerce.number().int().min(1).max(100).default(30), before: z.coerce.number().int().positive().optional(), runeId: z.string().max(40).optional() }));
  return walletActivity(decodeURIComponent(params.address), q);
});
