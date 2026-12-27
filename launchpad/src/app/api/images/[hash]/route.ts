import { getDb } from "@/server/db";
import { route, UserError } from "@/server/http";

export const GET = route(async (_req, p) => {
  const row = /^[0-9a-f]{64}$/.test(p.hash) ? await (await getDb()).selectFrom("images").selectAll().where("hash", "=", p.hash).executeTakeFirst() : undefined;
  if (!row) throw new UserError("Image not found.", 404);
  return new Response(new Uint8Array(Buffer.from(row.data, "base64")), { headers: { "content-type": row.mime, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" } });
});
