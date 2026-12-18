import { createHash } from "node:crypto";
import { z } from "zod";
import { audit } from "@scribe/db";
import { xLength } from "@scribe/core";
import { route, body, ApiError } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";
import { xClient, lastXVerification } from "@/lib/server/x";

export const dynamic = "force-dynamic";
const Input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve") }),
  z.object({ action: z.literal("reject"), note: z.string().max(300).optional() }),
  z.object({ action: z.literal("edit"), text: z.string().trim().min(1).max(1000) }),
  z.object({ action: z.literal("publish") }),
  z.object({ action: z.literal("requeue") }),
]);

export const POST = route<{ id: string }>(async ({ req, params, admin, ip }) => {
  const input = await body(req, Input);
  const post = await prisma.post.findUnique({ where: { id: params.id } });
  if (!post) throw new ApiError(404, "Post not found");
  const by = admin!.username;

  if (input.action === "edit") {
    if (!["PENDING_REVIEW", "APPROVED", "FAILED"].includes(post.status)) throw new ApiError(409, "Only unpublished posts can be edited");
    if (xLength(input.text) > 280) throw new ApiError(400, `Post is ${xLength(input.text)} characters; X allows 280 (links count as 23)`);
    const hash = createHash("sha256").update(input.text.toLowerCase().replace(/\s+/g, " ")).digest("hex");
    const dup = await prisma.post.findFirst({ where: { contentHash: hash, id: { not: post.id } } });
    if (dup) throw new ApiError(409, "An identical post already exists");
    await prisma.post.update({ where: { id: post.id }, data: { text: input.text, contentHash: hash, status: "PENDING_REVIEW", reviewedBy: null, reviewedAt: null } });
  } else if (input.action === "approve") {
    const r = await prisma.post.updateMany({ where: { id: post.id, status: "PENDING_REVIEW" }, data: { status: "APPROVED", reviewedBy: by, reviewedAt: new Date() } });
    if (!r.count) throw new ApiError(409, "Only posts pending review can be approved");
  } else if (input.action === "reject") {
    const r = await prisma.post.updateMany({ where: { id: post.id, status: { in: ["PENDING_REVIEW", "APPROVED", "FAILED"] } }, data: { status: "REJECTED", reviewedBy: by, reviewedAt: new Date(), lastError: input.note ?? null } });
    if (!r.count) throw new ApiError(409, "This post can no longer be rejected");
  } else if (input.action === "requeue") {
    const r = await prisma.post.updateMany({ where: { id: post.id, status: "FAILED" }, data: { status: "APPROVED", attempts: 0, lastError: null } });
    if (!r.count) throw new ApiError(409, "Only failed posts can be re-queued");
  } else {
    // Publish one approved post now, on explicit operator request.
    const x = xClient();
    if (!x) throw new ApiError(409, "X credentials are not configured");
    if (!(await lastXVerification())?.ok) throw new ApiError(409, "Verify the X credentials in Settings first");
    const claimed = await prisma.post.updateMany({ where: { id: post.id, status: "APPROVED" }, data: { status: "PUBLISHING", attempts: { increment: 1 } } });
    if (!claimed.count) throw new ApiError(409, "Only approved posts can be published");
    try {
      const res = await x.post(post.text);
      await prisma.post.update({ where: { id: post.id }, data: { status: "PUBLISHED", externalId: res.id, publishedAt: new Date(), lastError: null } });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await prisma.post.update({ where: { id: post.id }, data: { status: "FAILED", lastError: msg.slice(0, 1000) } });
      await audit(prisma, by, "post.publish_failed", post.id, { error: msg }, ip);
      throw new ApiError(502, msg);
    }
  }
  await audit(prisma, by, `post.${input.action}`, post.id, {}, ip);
  return { post: await prisma.post.findUnique({ where: { id: post.id } }) };
}, { admin: true });
