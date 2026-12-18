import "server-only";
import { llmConfigFromEnv } from "@scribe/core";
import { getSetting } from "@scribe/db";
import { prisma } from "./db";
import { sources, indexers, xConfigured } from "./providers";
import { signerConfigured } from "./signer";
import { lastXVerification } from "./x";

export type IntegrationStatus = { key: string; name: string; configured: boolean; detail: string; required: boolean; envVars: string[]; lastTest?: { ok: boolean; message: string; at: string } | null };

/** What is configured, by presence of settings only. Secret values are never read back. */
export async function integrations(): Promise<IntegrationStatus[]> {
  const tests = await getSetting<Record<string, { ok: boolean; message: string; at: string }>>(prisma, "integration.tests", {});
  const xv = await lastXVerification();
  const chain = sources();
  const idx = indexers();
  return [
    { key: "chain", name: "Chain data", configured: true, required: true, detail: chain.all.map((s) => s.name).join(" → "), envVars: ["ESPLORA_URL", "BITCOIN_RPC_URL", "BITCOIN_RPC_USER", "BITCOIN_RPC_PASSWORD"], lastTest: tests.chain ?? null },
    { key: "indexer", name: "Protocol indexer (supply, holders, inscription numbers)", configured: idx.length > 0, required: false, detail: idx.length ? idx.map((i) => i.name).join(" → ") : "None. Rune supply, holder counts and inscription numbers are shown as unavailable.", envVars: ["ORD_URL", "UNISAT_API_KEY", "HIRO_API_KEY", "INDEXER_PRIORITY"], lastTest: tests.indexer ?? null },
    { key: "llm", name: "Language model (Anthropic)", configured: llmConfigFromEnv(process.env) !== null, required: false, detail: llmConfigFromEnv(process.env) ? "API credentials present" : "Not configured. Chat answers with direct data lookups; observations use templates.", envVars: ["ANTHROPIC_API_KEY"], lastTest: tests.llm ?? null },
    { key: "x", name: "X (posting)", configured: xConfigured(), required: false, detail: !xConfigured() ? "Not configured. Posts are drafted for review but never published." : xv?.ok ? `Verified as @${xv.username}` : "Credentials present, not yet verified", envVars: ["X_API_KEY", "X_API_SECRET", "X_ACCESS_TOKEN", "X_ACCESS_SECRET"], lastTest: xv ? { ok: xv.ok, message: xv.ok ? `@${xv.username}` : xv.error ?? "failed", at: xv.at } : null },
    { key: "signer", name: "Treasury signing service", configured: signerConfigured(), required: false, detail: signerConfigured() ? `At ${new URL(process.env.SIGNER_URL!).host}` : "Not configured. Treasury actions can be proposed and approved, but not executed.", envVars: ["SIGNER_URL", "SIGNER_SHARED_SECRET"], lastTest: tests.signer ?? null },
    { key: "redis", name: "Redis (rate limiting)", configured: !!process.env.REDIS_URL, required: false, detail: process.env.REDIS_URL ? "Shared rate limits across instances" : "In-memory rate limits (single instance only)", envVars: ["REDIS_URL"] },
  ];
}
