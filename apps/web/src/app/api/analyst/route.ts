import { z } from "zod";
import { prisma } from "@rune/db";
import { analyze, analystClientFromEnv, analystConfigFromEnv, type AnalystClient } from "@rune/intel";
import { body, route } from "@/lib/server/api";
import { log } from "@/lib/server/log";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

let client: AnalystClient | null | undefined;

/** Whether the analyst is configured (public), plus the signed-in user's history. */
export const GET = route({}, async ({ user }) => {
  const history = user ? await prisma.aiQuery.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 30 }) : [];
  return { configured: Boolean(analystClientFromEnv()), history };
});

export const POST = route({ auth: true, rpm: 6 }, async ({ req, user }) => {
  const b = await body(req, z.object({
    question: z.string().trim().min(3).max(2000),
    context: z.array(z.object({ question: z.string().max(2000), answer: z.string().max(4000) })).max(3).optional(),
  }));
  if (client === undefined) client = analystClientFromEnv();
  const cfg = analystConfigFromEnv();
  const result = await analyze(b.question, { client, config: cfg, signal: req.signal, context: b.context });
  if (result.status !== "unavailable") {
    log.info({ status: result.status, ms: result.ms, calls: result.toolCalls.length }, "analyst query");
    await prisma.aiQuery.create({
      data: {
        userId: user!.id,
        question: b.question,
        answer: (result.status === "answered" ? { status: result.status, ...result.answer, model: result.model, fallback: result.fallback } : { status: result.status, reason: result.reason }) as object,
        toolCalls: result.toolCalls.map((c) => ({ id: c.id, tool: c.tool, input: c.input, ok: c.ok, ms: c.ms })) as object,
        model: result.status === "answered" ? result.model : cfg.model,
        ms: result.ms,
      },
    });
  }
  // Tool result bodies stay server-side; the client gets the verified answer and call metadata.
  if (result.status === "unavailable") return result;
  return { ...result, toolCalls: result.toolCalls.map((c) => ({ id: c.id, tool: c.tool, input: c.input, ok: c.ok, ms: c.ms })) };
});
