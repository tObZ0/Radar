/**
 * Claude integration for Scribe: grounded Q&A with read-only tools, and an observation writer
 * whose output is rejected unless every number and identifier is present in the event facts.
 */
import Anthropic from "@anthropic-ai/sdk";
import { OBSERVATION_WRITER_PROMPT, SCRIBE_SYSTEM_PROMPT } from "./prompt";
import { runTool, toolDefinitions, type Toolset } from "./tools";
import type { CandidateEvent, EvidenceRef } from "../intel/detectors";
import { verifyGrounding, type ComposedObservation } from "../intel/compose";

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export type LlmConfig = { provider: "anthropic"; model: string; effort: Effort; apiKey?: string };

export const DEFAULT_MODEL = "claude-opus-5-5";

export function llmConfigFromEnv(env: Record<string, string | undefined> = process.env, overrides: Partial<LlmConfig> = {}): LlmConfig | null {
  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey && !env.ANTHROPIC_AUTH_TOKEN) return null;
  return {
    provider: "anthropic",
    model: overrides.model || env.SCRIBE_MODEL || DEFAULT_MODEL,
    effort: (overrides.effort || (env.SCRIBE_EFFORT as Effort) || "medium") as Effort,
    apiKey,
  };
}

export type ChatTurn = { role: "user" | "assistant"; content: string };
export type ToolCallRecord = { name: string; input: unknown; ok: boolean; error?: string; evidence: EvidenceRef[] };
export type ChatAnswer = { text: string; toolCalls: ToolCallRecord[]; evidence: EvidenceRef[]; model: string; stopReason: string | null; usage: { input: number; output: number } };

const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export class ScribeLLM {
  private client: Anthropic;
  constructor(readonly cfg: LlmConfig) {
    this.client = new Anthropic(cfg.apiKey ? { apiKey: cfg.apiKey, maxRetries: 2 } : { maxRetries: 2 });
  }

  /** Manual tool loop (read-only tools, bounded iterations). */
  async answer(history: ChatTurn[], question: string, toolset: Toolset, maxIterations = 8): Promise<ChatAnswer> {
    const messages: Anthropic.Beta.BetaMessageParam[] = [...history.map((h) => ({ role: h.role, content: h.content })), { role: "user", content: question }];
    const tools = toolDefinitions() as Anthropic.Beta.BetaTool[];
    const toolCalls: ToolCallRecord[] = [];
    let input = 0;
    let output = 0;
    for (let i = 0; i < maxIterations; i++) {
      const res = await this.client.beta.messages.create({
        model: this.cfg.model,
        max_tokens: 16000,
        betas: [FALLBACK_BETA],
        fallbacks: "default",
        system: [{ type: "text", text: SCRIBE_SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
        output_config: { effort: this.cfg.effort },
        tools,
        messages,
      });
      input += res.usage.input_tokens;
      output += res.usage.output_tokens;
      if (res.stop_reason === "refusal") {
        return this.done("Scribe could not answer that request.", toolCalls, res.model, res.stop_reason, input, output);
      }
      if (res.stop_reason === "pause_turn") {
        messages.push({ role: "assistant", content: res.content });
        continue;
      }
      const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (res.stop_reason !== "tool_use" || uses.length === 0) {
        const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("\n").trim();
        return this.done(text || "No answer was produced.", toolCalls, res.model, res.stop_reason, input, output);
      }
      messages.push({ role: "assistant", content: res.content });
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = await Promise.all(
        uses.map(async (u) => {
          try {
            const r = await runTool(toolset, u.name, u.input);
            toolCalls.push({ name: u.name, input: u.input, ok: true, evidence: r.evidence });
            return { type: "tool_result" as const, tool_use_id: u.id, content: JSON.stringify(r.data).slice(0, 60_000) };
          } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            toolCalls.push({ name: u.name, input: u.input, ok: false, error: msg, evidence: [] });
            return { type: "tool_result" as const, tool_use_id: u.id, content: `Unavailable: ${msg}`, is_error: true };
          }
        }),
      );
      messages.push({ role: "user", content: results });
    }
    return this.done("Scribe stopped after too many retrieval steps without an answer.", toolCalls, this.cfg.model, "max_iterations", input, output);
  }

  private done(text: string, toolCalls: ToolCallRecord[], model: string, stopReason: string | null, input: number, output: number): ChatAnswer {
    const seen = new Set<string>();
    const evidence = toolCalls.flatMap((t) => t.evidence).filter((e) => {
      const k = JSON.stringify(e);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return { text, toolCalls, evidence, model, stopReason, usage: { input, output } };
  }

  /** Model-written observation. Returns null unless it is fully grounded in the facts. */
  async writeObservation(ev: CandidateEvent): Promise<{ obs: ComposedObservation; model: string } | { rejected: string[] } | null> {
    const res = await this.client.beta.messages.create({
      model: this.cfg.model,
      max_tokens: 4000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      system: [{ type: "text", text: OBSERVATION_WRITER_PROMPT, cache_control: { type: "ephemeral" } }],
      output_config: {
        effort: "low",
        format: {
          type: "json_schema",
          schema: {
            type: "object",
            properties: { title: { type: "string" }, body: { type: "string" }, interpretation: { type: "string" }, post: { type: "string" } },
            required: ["title", "body", "interpretation", "post"],
            additionalProperties: false,
          },
        },
      },
      messages: [{ role: "user", content: JSON.stringify({ event: ev.type, headline: ev.headline, facts: ev.facts, interpretation_hint: ev.interpretation }) }],
    });
    if (res.stop_reason !== "end_turn") return null;
    const text = res.content.filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text").map((b) => b.text).join("");
    let parsed: ComposedObservation;
    try {
      const j = JSON.parse(text) as { title: string; body: string; interpretation: string; post: string };
      parsed = { title: j.title.slice(0, 120), body: j.body, interpretation: j.interpretation || null, post: j.post };
    } catch {
      return null;
    }
    const bad = [parsed.title, parsed.body, parsed.post, parsed.interpretation ?? ""].flatMap((t) => verifyGrounding(t, ev));
    if (bad.length) return { rejected: bad };
    return { obs: parsed, model: res.model };
  }

  /** Lightweight connectivity check for the settings page. */
  async ping(): Promise<{ ok: true; model: string } | { ok: false; error: string }> {
    try {
      const m = await this.client.models.retrieve(this.cfg.model);
      return { ok: true, model: m.id };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
}
