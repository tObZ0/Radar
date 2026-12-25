import { NextResponse } from "next/server";
import { z } from "zod";
import { aiEnabled, askAgent } from "@/lib/server/ai";
import { ApiError, readBody, route } from "@/lib/server/http";
import { limit } from "@/lib/server/ratelimit";
import { addExchange, getMessages, getToken } from "@/lib/server/repo";
import { ensureSession } from "@/lib/server/session";
import { messageSchema } from "@/lib/validate";

export const maxDuration = 60;

export const POST = route<{ params: Promise<{ slug: string }> }>(async (req, ctx) => {
  const { message } = await readBody(req, z.object({ message: messageSchema }));
  const token = await getToken((await ctx.params).slug);
  if (!token) throw new ApiError(404, "That token was not found.");
  await limit(req, "chat");
  const session = await ensureSession();
  const thread = { tokenId: token.id, sessionId: session };
  const history = await getMessages(thread, 20);
  const reply = await askAgent(token, history, message);
  return NextResponse.json({ message: await addExchange(thread, session, message, reply), demo: !aiEnabled() });
});
