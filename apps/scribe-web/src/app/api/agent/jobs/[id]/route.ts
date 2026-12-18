import { z } from "zod";
import { audit } from "@scribe/db";
import { route, body, ApiError } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const POST = route<{ id: string }>(async ({ req, params, admin, ip }) => {
  const { action } = await body(req, z.object({ action: z.enum(["retry", "cancel"]) }));
  const r =
    action === "retry"
      ? await prisma.job.updateMany({ where: { id: params.id, status: { in: ["FAILED", "CANCELLED"] } }, data: { status: "PENDING", attempts: 0, runAfter: new Date(), lastError: null } })
      : await prisma.job.updateMany({ where: { id: params.id, status: "PENDING" }, data: { status: "CANCELLED", finishedAt: new Date() } });
  if (r.count === 0) throw new ApiError(409, action === "retry" ? "Only failed or cancelled jobs can be retried" : "Only pending jobs can be cancelled");
  await audit(prisma, admin!.username, `job.${action}`, params.id, {}, ip);
  return { ok: true };
}, { admin: true });
