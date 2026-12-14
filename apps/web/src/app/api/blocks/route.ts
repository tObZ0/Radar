import { kickIndexer } from "@/lib/server/indexer";
import { z } from "zod";
import { recentBlocks } from "@rune/intel";
import { query, route } from "@/lib/server/api";
import { cached } from "@/lib/server/cache";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Latest indexed blocks with their rune activity. */
export const GET = route({ maxAge: 10 }, async ({ req }) => {
  kickIndexer();
  const q = query(req, z.object({ limit: z.coerce.number().int().min(1).max(100).default(24) }));
  return { blocks: await cached(`blocks:${q.limit}`, 10_000, () => recentBlocks(q.limit)) };
});
