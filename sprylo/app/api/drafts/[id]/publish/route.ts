import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyToken } from "@/lib/server/chain";
import { type DraftContext, editableDraft } from "@/lib/server/draft-access";
import { ApiError, readBody, route } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";
import { addressTaken, publishDraft } from "@/lib/server/repo";
import { addressSchema } from "@/lib/validate";

export const POST = route<DraftContext>(async (req, ctx) => {
  const { draft, session, launch } = await editableDraft(ctx);
  const { address: raw } = await readBody(req, z.object({ address: addressSchema }));
  await limit(req, "publish");
  if (await addressTaken(raw)) throw new ApiError(409, "That contract address is already listed on Sprylo.");
  const address = await verifyToken(raw, launch.name, launch.ticker);
  const slug = await publishDraft(draft.id, session, launch, address);
  if (!slug) throw new ApiError(409, "That token is already published.");
  return NextResponse.json({ slug });
});
