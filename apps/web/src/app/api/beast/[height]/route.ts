import { z } from "zod";
import { BASELINE, GUESS_MEMORY, live } from "@/lib/beast/life";
import { HttpError, ok, route } from "@/lib/server/api";
import { pastBlocks } from "@/lib/server/bitcoin";

export const dynamic = "force-dynamic";

/** GET /api/beast/:height — one past step, so a guess can be settled after its block has left the trail. */
export const GET = route<{ height: string }>({ rpm: 20 }, async ({ params }) => {
  const height = z.coerce.number().int().positive().parse(params.height);
  const blocks = await pastBlocks(height, BASELINE + 1, GUESS_MEMORY);
  if (!blocks) throw new HttpError(404, "NOT_FOUND", `Block must be mined and among the latest ${GUESS_MEMORY}`);
  return ok(live(blocks).steps[0]!, { source: "mempool.space" });
});
