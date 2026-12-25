import { spritePng } from "@/lib/server/avatar";
import { ApiError, route } from "@/lib/server/http";
import { getToken } from "@/lib/server/repo";

export const GET = route<{ params: Promise<{ slug: string }> }>(async (_req, ctx) => {
  const token = await getToken((await ctx.params).slug);
  if (!token) throw new ApiError(404, "That token was not found.");
  return new Response(new Uint8Array(await spritePng(token.sprite)), {
    headers: { "content-type": "image/png", "cache-control": "public, max-age=3600, s-maxage=86400" },
  });
});
