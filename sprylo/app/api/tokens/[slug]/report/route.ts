import { NextResponse } from "next/server";
import { z } from "zod";
import { REPORT_REASONS } from "@/lib/config";
import { ApiError, readBody, route } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";
import { addReport, getToken } from "@/lib/server/repo";
import { ensureSession } from "@/lib/server/session";

export const POST = route<{ params: Promise<{ slug: string }> }>(async (req, ctx) => {
  const { reason, details } = await readBody(req, z.object({
    reason: z.enum(REPORT_REASONS, "Choose a reason."), details: z.string().trim().max(500, "Keep the details under 500 characters.").default(""),
  }));
  const token = await getToken((await ctx.params).slug);
  if (!token) throw new ApiError(404, "That token was not found.");
  await limit(req, "report");
  await addReport(token.id, await ensureSession(), reason, details);
  return NextResponse.json({ ok: true });
});
