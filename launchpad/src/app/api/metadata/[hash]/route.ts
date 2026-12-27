import { getDb } from "@/server/db";
import { route, UserError } from "@/server/http";

/** The exact JSON whose keccak256 is committed on-chain as metadataHash. */
export const GET = route(async (_req, p) => {
  const row = /^0x[0-9a-f]{64}$/.test(p.hash) ? await (await getDb()).selectFrom("metadata").select("json").where("hash", "=", p.hash).executeTakeFirst() : undefined;
  if (!row) throw new UserError("Metadata not found.", 404);
  return new Response(row.json, { headers: { "content-type": "application/json", "cache-control": "public, max-age=31536000, immutable" } });
});
