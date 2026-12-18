import { z } from "zod";
import { audit } from "@scribe/db";
import { route, body, ApiError } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const POST = route<{ id: string }>(async ({ req, params, admin, ip }) => {
  const { action } = await body(req, z.object({ action: z.enum(["retry", "promote"]) }));
  // retry: re-run analysis on a failed event. promote: write an observation for an event the agent judged routine.
  const from = action === "retry" ? ["FAILED"] : ["ROUTINE"];
  const r = await prisma.detectedEvent.updateMany({ where: { id: params.id, status: { in: from as ("FAILED" | "ROUTINE")[] } }, data: { status: "DETECTED", attempts: 0, lastError: null, ...(action === "promote" ? { data: { promotedBy: admin!.username } } : {}) } });
  if (r.count === 0) throw new ApiError(409, action === "retry" ? "Only failed events can be retried" : "Only routine events can be promoted");
  await audit(prisma, admin!.username, `event.${action}`, params.id, {}, ip);
  return { ok: true };
}, { admin: true });
