import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/server/admin";
import { ApiError, readBody, route } from "@/lib/server/http";
import { moderate } from "@/lib/server/repo";

export const POST = route(async (req) => {
  await requireAdmin();
  const { id, action } = await readBody(req, z.object({ id: z.string().max(80), action: z.enum(["hide", "show", "feature", "dismiss"]) }));
  if (!(await moderate(id, action))) throw new ApiError(404, "That token was not found.");
  return NextResponse.json({ ok: true });
});
