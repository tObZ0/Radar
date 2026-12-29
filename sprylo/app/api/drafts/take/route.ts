import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, readBody, route } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";
import { takeDraft } from "@/lib/server/repo";
import { ensureSession } from "@/lib/server/session";

export const POST = route(async (req) => {
  await limit(req, "publish");
  const { key } = await readBody(req, z.object({ key: z.string().min(10).max(100) }));
  const id = await takeDraft(key, await ensureSession());
  if (!id) throw new ApiError(410, "That link was already used or has expired. Make a new one in the browser that has your draft.");
  return NextResponse.json({ id });
});
