import { NextResponse } from "next/server";
import { z } from "zod";
import { launchIssue } from "@/lib/policy";
import { isAdmin } from "@/lib/server/admin";
import { aiEnabled, askHost } from "@/lib/server/ai";
import { makeAvatar } from "@/lib/server/avatar";
import { ApiError, readBody, route } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";
import { addExchange, createDraft, getDraft, getMessages, publicDraft, saveDraft } from "@/lib/server/repo";
import { ensureSession } from "@/lib/server/session";
import type { HostReply, Launch } from "@/lib/types";
import { messageSchema } from "@/lib/validate";

export const maxDuration = 120;

const Body = z.object({ draftId: z.uuid().nullish(), message: messageSchema });

export const POST = route(async (req) => {
  const { draftId, message } = await readBody(req, Body);
  await limit(req, "host");
  const session = await ensureSession();
  const existing = draftId ? await getDraft(draftId, session) : null;
  if (draftId && !existing) throw new ApiError(404, "That draft was not found. Start over to make a new one.");
  if (existing?.status === "published") throw new ApiError(409, "This token is already published, so it can't be changed.");

  const history = existing ? await getMessages({ draftId: existing.id }, 24) : [];
  // Keep the first turn from the creator after trimming.
  while (history[0]?.role === "assistant") history.shift();
  const admin = await isAdmin();
  const turn = await askHost(history, existing?.launch ?? null, message, admin);
  const issue = turn.launch && !admin ? launchIssue(turn.launch) : null;
  if (issue) Object.assign(turn, { launch: null, redraw: false, quickReplies: [], reply: issue });

  let draft = existing ?? (await createDraft(session));
  let notice: string | null = null;
  if (turn.launch) {
    const old = draft.launch;
    const redraw = turn.redraw || !old;
    let variant = draft.variant;
    let art: Pick<Launch, "sprite" | "avatarSource">;
    if (redraw) {
      variant = old ? variant + 1 : 0;
      const made = await makeAvatar(turn.launch, variant);
      art = { sprite: made.sprite, avatarSource: made.avatarSource };
      notice = made.notice;
    } else {
      art = { sprite: old.sprite, avatarSource: old.avatarSource };
    }
    const saved = await saveDraft(draft.id, session, { ...turn.launch, ...art }, variant);
    if (!saved) throw new ApiError(409, "This token is already published, so it can't be changed.");
    draft = saved;
  }
  const reply = await addExchange({ draftId: draft.id }, session, message, turn.reply);
  return NextResponse.json({
    draft: publicDraft(draft), message: reply, quickReplies: turn.quickReplies, updated: Boolean(turn.launch), demo: !aiEnabled(), notice,
  } satisfies HostReply);
});
