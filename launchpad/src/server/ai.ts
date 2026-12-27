import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Suggestion } from "@/lib/types";
import { launchSchema } from "@/lib/validation";
import { getConfig } from "./config";
import { UserError } from "./http";
import { exampleAssistant } from "./ai-example";

const Output = z.object({
  reply: z.string().describe("Short plain-language message to the creator: what you suggest or changed, or a question if the description is too thin."),
  suggestion: z.object({
    name: z.string(), symbol: z.string().describe("2 to 10 characters, A-Z and 0-9"), description: z.string().describe("60 to 500 characters of plain factual copy"),
    launchType: z.enum(["taxfree", "taxed", "fair"]), quote: z.string().describe("Symbol of a listed pricing token"),
    buyTaxPct: z.number().int().describe("0 unless taxed, else 1 to 5"), sellTaxPct: z.number().int().describe("0 unless taxed, else 1 to 5"),
    walletLimitShares: z.number().int().describe("Fair Launch only, 0 to 1000 of 1,000 shares; 0 means no limit"),
    reasons: z.object({ naming: z.string(), launchType: z.string(), tax: z.string() }),
  }),
});

const SYSTEM = `You help creators set up a token launch on a launchpad for serious projects on X Layer. You suggest a name, ticker, description, launch type and tax settings, and explain each choice in one or two sentences.

How launches work here:
- Every launch has a fixed supply of 1 billion tokens, no team allocation and no listing fee. Each trade before graduation pays 1%, of which the creator gets 0.30 points until graduation.
- taxfree: 80% of supply is sold on a bonding curve, 20% goes to the pool. Price rises as tokens sell. No tax ever.
- taxed: the same curve. After graduation, pool buys and sells pay a tax of 1% to 5%, set separately. 90% of the tax goes to holders in the pricing token and 10% to the platform. Higher tax discourages trading.
- fair: 1,000 fixed-price shares for 50% of supply; everyone pays the same price. A wallet limit in shares is optional.
- At sell-out the raise goes into a Uniswap V2 pool and the liquidity is burned. Settings cannot be changed after launch.

Write descriptions as sober, factual project copy about what the project does. Do not promise or hint at profit, price growth or returns, call the token safe, claim partnerships, audits or users the creator did not mention, or impersonate an existing company. If the creator asks for that, say in the reply that you left it out. Do not give investment, tax or legal advice.

The creator can ask for changes. Keep everything they did not ask to change. The current draft is given with their latest message and may include their own edits, so treat it as the starting point. If the project is described too thinly, still give a reasonable draft and ask one question in the reply.`;

export type ChatMessage = { role: "user" | "assistant"; content: string };
export interface AssistResult { reply: string; suggestion: Suggestion; source: "model" | "example" }

export async function assist(messages: ChatMessage[], draft: Partial<Suggestion> | null): Promise<AssistResult> {
  const cfg = getConfig();
  if (!process.env.ANTHROPIC_API_KEY) {
    if (cfg.mode === "demo") return { ...normalise(exampleAssistant(messages, draft)), source: "example" };
    throw new UserError("The assistant is not set up on this server. You can still fill in the form yourself.", 503);
  }
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, authToken: null, timeout: 60_000, maxRetries: 1 });
  const last = messages[messages.length - 1];
  const history: Anthropic.Beta.BetaMessageParam[] = [
    ...messages.slice(0, -1).map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: `${last.content}\n\n<current_draft>${JSON.stringify(draft ?? {})}</current_draft>\n<listed_pricing_tokens>${cfg.quotes.map((q) => q.symbol).join(", ")}</listed_pricing_tokens>` },
  ];
  try {
    const res = await client.beta.messages.create({
      model: process.env.ANTHROPIC_MODEL || "claude-opus-5-6",
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages: history,
      output_config: { effort: "low", format: betaZodOutputFormat(Output) },
    });
    if (res.stop_reason === "refusal") throw new UserError("The assistant declined that request. Try describing the project differently.", 422);
    if (res.stop_reason !== "end_turn") throw new UserError("The assistant did not finish its answer. Try again.", 502);
    // Parsed here, after the stop reason is known: a declined answer carries no JSON.
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    let out;
    try { out = Output.parse(JSON.parse(text)); } catch { throw new UserError("The assistant gave an answer we could not read. Try again.", 502); }
    return { ...normalise(out), source: "model" };
  } catch (e) {
    if (e instanceof UserError) throw e;
    console.error("[ai]", e instanceof Anthropic.APIError ? `${e.status} ${e.name}` : e);
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new UserError("The assistant is not set up correctly on this server.", 503);
    if (e instanceof Anthropic.RateLimitError) throw new UserError("The assistant is busy. Try again in a minute.", 503);
    throw new UserError("The assistant is unavailable right now. You can still fill in the form yourself.", 502);
  }
}

/** Model output is untrusted input: force it into the ranges the launch form and contract accept. */
export function normalise(r: { reply: string; suggestion: Suggestion }): { reply: string; suggestion: Suggestion } {
  const s = r.suggestion;
  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(n) ? n : lo)));
  const taxed = s.launchType === "taxed";
  let name = s.name.replace(/\p{C}/gu, "").trim();
  while (new TextEncoder().encode(name).length > 32) name = [...name].slice(0, -1).join("").trimEnd();
  const symbol = s.symbol.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
  const out: Suggestion = {
    name, symbol: symbol.length >= 2 ? symbol : "TOKEN", description: s.description.trim().slice(0, 600), launchType: s.launchType,
    quote: getConfig().quotes.some((q) => q.symbol === s.quote) ? s.quote : "OKB", buyTaxPct: taxed ? clamp(s.buyTaxPct, 1, 5) : 0, sellTaxPct: taxed ? clamp(s.sellTaxPct, 1, 5) : 0,
    walletLimitShares: s.launchType === "fair" ? clamp(s.walletLimitShares, 0, 1000) : 0,
    reasons: { naming: s.reasons.naming.slice(0, 600), launchType: s.reasons.launchType.slice(0, 600), tax: s.reasons.tax.slice(0, 600) },
  };
  const ok = launchSchema.safeParse({ kind: out.launchType, name: out.name, symbol: out.symbol, description: out.description, quote: out.quote, buyTaxPct: out.buyTaxPct || 1, sellTaxPct: out.sellTaxPct || 1, walletLimitShares: out.walletLimitShares });
  if (!ok.success) throw new UserError("The assistant returned a draft that does not fit the launch rules. Try again.", 502);
  return { reply: r.reply.slice(0, 1500), suggestion: out };
}
