import { randomBytes } from "node:crypto";
import { z } from "zod";
import { fallbackAnswer, type ChatTurn } from "@scribe/core";
import { route, body, ApiError, ok } from "@/lib/server/http";
import { prisma } from "@/lib/server/db";
import { aiSettings, llm } from "@/lib/server/providers";
import { scribeToolset } from "@/lib/server/toolset";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
const CLIENT_COOKIE = "scribe_client";

export const POST = route(async ({ req, admin }) => {
  const settings = await aiSettings();
  if (!settings.chatEnabled) throw new ApiError(403, "Chat is disabled by the operator.");
  if (settings.chatRequiresAdmin && !admin) throw new ApiError(401, "The operator has limited chat to signed-in operators.");
  const input = await body(req, z.object({ message: z.string().trim().min(1).max(2000), threadId: z.string().max(40).optional() }));

  let clientKey = req.cookies.get(CLIENT_COOKIE)?.value;
  const fresh = !clientKey || !/^[A-Za-z0-9_-]{20,64}$/.test(clientKey);
  if (fresh) clientKey = randomBytes(24).toString("base64url");

  let thread = input.threadId ? await prisma.chatThread.findFirst({ where: { id: input.threadId, clientKey } }) : null;
  if (!thread) thread = await prisma.chatThread.create({ data: { clientKey: clientKey!, title: input.message.slice(0, 80) } });
  const prior = await prisma.chatMessage.findMany({ where: { threadId: thread.id }, orderBy: { createdAt: "desc" }, take: 12 });
  const history: ChatTurn[] = prior.reverse().map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

  await prisma.chatMessage.create({ data: { threadId: thread.id, role: "user", content: input.message } });
  const client = await llm();
  let answer;
  try {
    answer = client ? await client.answer(history, input.message, scribeToolset) : await fallbackAnswer(input.message, scribeToolset);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(JSON.stringify({ level: "error", component: "chat", message: msg }));
    throw new ApiError(502, `The language model request failed: ${msg.slice(0, 200)}`, "llm_error");
  }
  const saved = await prisma.chatMessage.create({ data: { threadId: thread.id, role: "assistant", content: answer.text, evidence: answer.evidence as object[], toolCalls: answer.toolCalls as object[], model: answer.model } });
  await prisma.chatThread.update({ where: { id: thread.id }, data: { updatedAt: new Date() } });

  const res = ok({ threadId: thread.id, message: saved, llm: !!client, usage: answer.usage });
  if (fresh) res.cookies.set(CLIENT_COOKIE, clientKey!, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 180 });
  return res;
}, { limit: { key: "chat", max: 12, windowSec: 60 } });
