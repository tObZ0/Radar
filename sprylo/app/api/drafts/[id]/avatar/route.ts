import { spritePng } from "@/lib/server/avatar";
import { type DraftContext, ownDraft } from "@/lib/server/draft-access";
import { ApiError, route } from "@/lib/server/http";
import { slugify } from "@/lib/server/repo";

export const GET = route<DraftContext>(async (_req, ctx) => {
  const { draft } = await ownDraft(ctx);
  if (!draft.launch) throw new ApiError(404, "This draft has no avatar yet.");
  return new Response(new Uint8Array(await spritePng(draft.launch.sprite)), {
    headers: {
      "content-type": "image/png",
      "content-disposition": `attachment; filename="${slugify(draft.launch.name)}-avatar.png"`,
      "cache-control": "private, no-store",
    },
  });
});
