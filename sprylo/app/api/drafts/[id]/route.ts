import { NextResponse } from "next/server";
import { LIMITS } from "@/lib/config";
import { launchIssue } from "@/lib/policy";
import { isAdmin } from "@/lib/server/admin";
import { type DraftContext, editableDraft, ownDraft } from "@/lib/server/draft-access";
import { ApiError, readBody, route } from "@/lib/server/http";
import { deleteDraft, getMessages, publicDraft, saveDraft } from "@/lib/server/repo";
import { editSchema } from "@/lib/validate";

export const GET = route<DraftContext>(async (_req, ctx) => {
  const { draft } = await ownDraft(ctx);
  return NextResponse.json({ draft: publicDraft(draft), messages: await getMessages({ draftId: draft.id }) });
});

export const PATCH = route<DraftContext>(async (req, ctx) => {
  const { draft, session, launch } = await editableDraft(ctx);
  const edit = await readBody(req, editSchema);
  // A new name carries into the text the creator left alone.
  const rename = (text: string, max: number) => text.replaceAll(launch.name, () => edit.name).slice(0, max);
  const greeting = rename(launch.greeting, LIMITS.greeting);
  const story = edit.story === launch.story ? rename(launch.story, LIMITS.story) : edit.story;
  const next = { ...launch, ...edit, story, greeting };
  const issue = (await isAdmin()) ? null : launchIssue(next);
  if (issue) throw new ApiError(422, issue);
  const saved = await saveDraft(draft.id, session, next, draft.variant);
  if (!saved) throw new ApiError(409, "This token is already published, so it can't be changed.");
  return NextResponse.json({ draft: publicDraft(saved) });
});

export const DELETE = route<DraftContext>(async (_req, ctx) => {
  const { draft, session } = await ownDraft(ctx);
  if (!(await deleteDraft(draft.id, session))) throw new ApiError(409, "A published token can't be deleted here.");
  return NextResponse.json({ ok: true });
});
