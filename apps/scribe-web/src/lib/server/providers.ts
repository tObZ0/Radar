import "server-only";
import { chainSources, protocolIndexers, llmConfigFromEnv, ScribeLLM, xCredentialsFromEnv, type Effort } from "@scribe/core";
import { getSetting } from "@scribe/db";
import { prisma } from "./db";

const g = globalThis as unknown as { __scribeSources?: ReturnType<typeof chainSources>; __scribeIdx?: ReturnType<typeof protocolIndexers> };

export const sources = () => (g.__scribeSources ??= chainSources(process.env));
export const indexers = () => (g.__scribeIdx ??= protocolIndexers(process.env));

export type AiSettings = { model: string; effort: Effort; chatEnabled: boolean; chatRequiresAdmin: boolean };
export const DEFAULT_AI: AiSettings = { model: process.env.SCRIBE_MODEL || "claude-opus-5-5", effort: (process.env.SCRIBE_EFFORT as Effort) || "medium", chatEnabled: true, chatRequiresAdmin: process.env.SCRIBE_CHAT_REQUIRES_ADMIN === "true" };

export async function aiSettings(): Promise<AiSettings> {
  return { ...DEFAULT_AI, ...(await getSetting<Partial<AiSettings>>(prisma, "ai", {})) };
}

/** LLM client using operator-chosen model/effort; null when no Anthropic credentials exist. */
export async function llm(): Promise<ScribeLLM | null> {
  const s = await aiSettings();
  const cfg = llmConfigFromEnv(process.env, { model: s.model, effort: s.effort });
  return cfg ? new ScribeLLM(cfg) : null;
}

export const xConfigured = () => xCredentialsFromEnv(process.env) !== null;
