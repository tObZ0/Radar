import { route, ApiError } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";

export const dynamic = "force-dynamic";
const SAFE = /^image\/(png|jpeg|gif|webp|avif)$/;

/**
 * Serves stored inscription bytes, but only for raster image types, with a locked-down CSP and
 * nosniff. HTML, SVG, JavaScript and everything else are never served from Scribe's origin.
 */
export const GET = route<{ id: string }>(async ({ params }) => {
  const id = params.id.toLowerCase();
  if (!/^[0-9a-f]{64}i\d+$/.test(id)) throw new ApiError(400, "Bad inscription id");
  const row = await prisma.inscription.findUnique({ where: { id }, select: { content: true, contentType: true, contentEncoding: true } });
  if (!row?.content) throw new ApiError(404, "Content not stored by Scribe");
  const type = row.contentType?.split(";")[0]?.trim() ?? "";
  if (!SAFE.test(type) || row.contentEncoding) throw new ApiError(415, "Scribe only serves raster image content");
  return new Response(new Uint8Array(row.content), {
    headers: {
      "content-type": type,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
}, { limit: { key: "content", max: 300, windowSec: 60 } });
