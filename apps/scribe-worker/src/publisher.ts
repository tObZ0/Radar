/**
 * Publisher: sends APPROVED posts to X, respecting frequency controls. Never runs unless X
 * credentials are configured AND auto-publish is switched on. Posts are only APPROVED by a
 * human reviewer in the UI.
 */
import { agentState } from "@scribe/db";
import type { Ctx } from "./context";

export async function publishDue(ctx: Ctx): Promise<{ published: number; reason?: string }> {
  const st = await agentState(ctx.db);
  if (st.paused) return { published: 0, reason: "paused" };
  if (!ctx.x) return { published: 0, reason: "X credentials not configured" };
  if (!st.autoPublish) return { published: 0, reason: "auto-publish disabled" };

  const last = await ctx.db.post.findFirst({ where: { status: "PUBLISHED" }, orderBy: { publishedAt: "desc" } });
  if (last?.publishedAt && Date.now() - last.publishedAt.getTime() < st.minPostIntervalMin * 60_000) return { published: 0, reason: "minimum interval" };
  const today = await ctx.db.post.count({ where: { status: "PUBLISHED", publishedAt: { gte: new Date(Date.now() - 86400_000) } } });
  if (today >= st.maxPostsPerDay) return { published: 0, reason: "daily cap reached" };

  // claim exactly one approved post
  const post = await ctx.db.post.findFirst({ where: { status: "APPROVED", attempts: { lt: 5 } }, orderBy: { createdAt: "asc" } });
  if (!post) return { published: 0 };
  const claimed = await ctx.db.post.updateMany({ where: { id: post.id, status: "APPROVED" }, data: { status: "PUBLISHING", attempts: { increment: 1 } } });
  if (claimed.count === 0) return { published: 0 };

  try {
    const res = await ctx.x.post(post.text);
    await ctx.db.post.update({ where: { id: post.id }, data: { status: "PUBLISHED", externalId: res.id, publishedAt: new Date(), lastError: null } });
    await ctx.log("info", "publisher", "Published post to X", { postId: post.id, externalId: res.id });
    return { published: 1 };
  } catch (e) {
    const err = e as Error & { retryable?: boolean };
    const retry = err.retryable && post.attempts + 1 < 5;
    await ctx.db.post.update({ where: { id: post.id }, data: { status: retry ? "APPROVED" : "FAILED", lastError: err.message.slice(0, 1000) } });
    await ctx.log(retry ? "warn" : "error", "publisher", `X publish ${retry ? "will retry" : "failed"}`, { postId: post.id, error: err.message });
    return { published: 0, reason: err.message };
  }
}
