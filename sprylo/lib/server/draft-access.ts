import "server-only";
import { z } from "zod";
import type { Launch } from "../types";
import { ApiError } from "./http";
import { getDraft, type StoredDraft } from "./repo";
import { readSession } from "./session";

export type DraftContext = { params: Promise<{ id: string }> };

/** Loads a draft only for the browser session that made it. */
export async function ownDraft(ctx: DraftContext): Promise<{ draft: StoredDraft; session: string }> {
  const { id } = await ctx.params;
  const session = await readSession();
  const draft = session && z.uuid().safeParse(id).success ? await getDraft(id, session) : null;
  if (!session || !draft) throw new ApiError(404, "That draft was not found.");
  return { draft, session };
}

export async function editableDraft(ctx: DraftContext) {
  const { draft, session } = await ownDraft(ctx);
  if (draft.status === "published") throw new ApiError(409, "This token is already published, so it can't be changed.");
  if (!draft.launch) throw new ApiError(409, "Describe your token to Sprylo first.");
  return { draft, session, launch: draft.launch as Launch };
}
