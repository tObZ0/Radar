import { z } from "zod";
import { LIMITS } from "@/lib/validation";
import { assist } from "@/server/ai";
import { requireSession } from "@/server/auth";
import { body, clientIp, rateLimit, route } from "@/server/http";
import type { Suggestion } from "@/lib/types";

export const maxDuration = 90;
const Input = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(LIMITS.aiMessage) })).min(1).max(16)
    .refine((m) => m[0].role === "user" && m[m.length - 1].role === "user", "The last message must be yours"),
  draft: z.object({
    name: z.string().max(64), symbol: z.string().max(16), description: z.string().max(LIMITS.description), launchType: z.enum(["taxfree", "taxed", "fair"]), quote: z.string().max(20),
    buyTaxPct: z.number(), sellTaxPct: z.number(), walletLimitShares: z.number(),
  }).partial().nullable().default(null),
});
export const POST = route(async (req) => {
  const { address } = await requireSession();
  // Accounts are free to create in demo mode, so the address limit is backed by one per IP.
  await rateLimit(`ai:${address}`, 8, 60);
  await rateLimit(`ai-day:${address}`, 80, 86_400);
  await rateLimit(`ai-ip:${clientIp(req)}`, 200, 86_400);
  const x = await body(req, Input, 48_000);
  return assist(x.messages, x.draft as Partial<Suggestion> | null);
});
