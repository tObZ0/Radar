import { NextResponse } from "next/server";
import { type DraftContext, editableDraft } from "@/lib/server/draft-access";
import { route } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";
import { offerDraft } from "@/lib/server/repo";

/** Makes a one-time link that opens this draft in another browser. */
export const POST = route<DraftContext>(async (req, ctx) => {
  const { draft } = await editableDraft(ctx);
  await limit(req, "publish");
  return NextResponse.json({ key: await offerDraft(draft.id) });
});
