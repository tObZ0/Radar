import { NextResponse } from "next/server";
import { makeAvatar } from "@/lib/server/avatar";
import { type DraftContext, editableDraft } from "@/lib/server/draft-access";
import { ApiError, route } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";
import { publicDraft, saveDraft } from "@/lib/server/repo";

export const maxDuration = 120;

export const POST = route<DraftContext>(async (req, ctx) => {
  const { draft, session, launch } = await editableDraft(ctx);
  await limit(req, "avatar");
  const variant = draft.variant + 1;
  const { sprite, avatarSource, notice } = await makeAvatar(launch, variant);
  const saved = await saveDraft(draft.id, session, { ...launch, sprite, avatarSource }, variant);
  if (!saved) throw new ApiError(409, "This token is already published, so it can't be changed.");
  return NextResponse.json({ draft: publicDraft(saved), notice });
});
