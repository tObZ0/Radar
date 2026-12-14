import type { NextRequest } from "next/server";
import { prisma } from "@rune/db";
import { indexTip } from "@rune/intel";
import { currentUser } from "@/lib/server/auth";
import { rateLimit } from "@/lib/server/ratelimit";
import { clientIp } from "@/lib/server/api";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Server-sent events: `tip` when a new block is indexed (with etchings it
 * contained) and `notifications` (unread count) for signed-in users. Polls
 * the database every few seconds; the browser reconnects automatically when
 * the stream ends after ~4 minutes.
 */
export async function GET(req: NextRequest) {
  const rl = await rateLimit(`sse:${clientIp(req)}`, 30, 60);
  if (!rl.ok) return new Response("rate limited", { status: 429 });
  const user = await currentUser();
  const enc = new TextEncoder();
  let lastHeight = -1, lastUnread = -1, closed = false;
  const stream = new ReadableStream({
    async start(ctrl) {
      const send = (event: string, data: unknown) => ctrl.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      ctrl.enqueue(enc.encode("retry: 5000\n\n"));
      const started = Date.now();
      req.signal.addEventListener("abort", () => (closed = true));
      while (!closed && Date.now() - started < 240_000) {
        try {
          const tip = await indexTip();
          if (tip && tip.height !== lastHeight) {
            const etchings = lastHeight >= 0
              ? await prisma.rune.findMany({ where: { block: { gt: lastHeight, lte: tip.height } }, orderBy: [{ block: "desc" }, { txIndex: "desc" }], take: 20, select: { id: true, spacedName: true, symbol: true, block: true, mintable: true } })
              : [];
            send("tip", { height: tip.height, time: tip.time, etchings });
            lastHeight = tip.height;
          }
          if (user) {
            const unread = await prisma.notificationDelivery.count({ where: { userId: user.id, channel: "IN_APP", readAt: null } });
            if (unread !== lastUnread) send("notifications", { unread });
            lastUnread = unread;
          }
          ctrl.enqueue(enc.encode(": ping\n\n"));
        } catch {
          send("error", { message: "temporarily unavailable" });
        }
        await new Promise((r) => setTimeout(r, 4000));
      }
      try { ctrl.close(); } catch { /* already closed */ }
    },
    cancel() { closed = true; },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" } });
}
