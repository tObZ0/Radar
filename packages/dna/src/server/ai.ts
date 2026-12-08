import Anthropic from "@anthropic-ai/sdk";
import { prisma, type Prisma } from "@radar/db";
import type { DnaProfile, EvidenceRef } from "../types";
import { fmtDuration, fmtUsd, pct } from "../util";
import { dnaConfig } from "./config";

export interface AiParagraph {
  text: string;
  /** Evidence ids (E1…) and metric keys (M:…) the paragraph relies on. */
  citations: string[];
}

export interface AiReport {
  headline: string;
  sections: { title: string; paragraphs: AiParagraph[] }[];
  caveats: string[];
  model: string;
  generatedAt: string;
  /** Paragraphs removed by validation because they cited nothing valid. */
  rejected: number;
  evidence: Record<string, EvidenceRef>;
}

/** Compact, fully computed evidence pack: the only thing the model sees. */
export function evidencePack(p: DnaProfile) {
  const evidence: Record<string, EvidenceRef> = {};
  let i = 0;
  const ref = (e: EvidenceRef) => {
    const found = Object.entries(evidence).find(([, v]) => v.hash === e.hash && v.label === e.label);
    if (found) return found[0];
    const id = `E${++i}`;
    evidence[id] = e;
    return id;
  };
  const m = p.metrics;
  const metrics: Record<string, string> = {
    "M:totalTxs": String(m.totalTxs),
    "M:swaps": String(m.swaps),
    "M:tokensTraded": String(m.tokensTraded),
    "M:activeDays": String(m.activeDays),
    "M:closedPositions": String(m.closedPositions),
    "M:openPositions": String(m.openPositions),
    "M:realizedPnl": m.realizedPnlUsd.value === null ? `unavailable (${m.realizedPnlUsd.reason})` : `${fmtUsd(m.realizedPnlUsd.value)}${m.realizedPnlUsd.reason ? ` (${m.realizedPnlUsd.reason})` : ""}`,
    "M:unrealizedPnl": m.unrealizedPnlUsd.value === null ? `unavailable (${m.unrealizedPnlUsd.reason})` : `${fmtUsd(m.unrealizedPnlUsd.value)} (estimate)`,
    "M:winRate": m.winRate.value === null ? "unavailable" : `${pct(m.winRate.value)} (${m.winRate.reason})`,
    "M:medianHolding": fmtDuration(m.medianHoldingSeconds.value),
    "M:medianBuy": fmtUsd(m.medianBuyUsd.value),
    "M:tradesPerWeek": m.tradesPerWeek.value === null ? "unavailable" : m.tradesPerWeek.value.toFixed(1),
    "M:historyComplete": p.quality.coverage.complete ? "yes" : "no, most recent history only",
    "M:earlyHits": `${p.early.hits} of ${p.early.evaluated} evaluated entries rose ≥50% within 30 days`,
    "M:medianTokenAgeAtEntry": p.early.medianTokenAgeDays === null ? "unavailable" : `${p.early.medianTokenAgeDays.toFixed(1)} days`,
  };
  for (const s of Object.values(p.scores)) metrics[`M:score.${s.key}`] = s.value === null ? `not scored (${s.explanation})` : `${s.value}/100, confidence ${s.confidence}, sample ${s.sampleSize}. ${s.explanation}`;
  return {
    evidence,
    pack: {
      wallet: p.wallet,
      network: p.network.name,
      dataMode: p.dataMode,
      metrics,
      classifications: p.classifications.map((c) => ({ label: c.label, confidence: c.confidence, rationale: c.rationale, criteria: c.criteria.map((x) => `${x.metric}: ${x.display} (requires ${x.thresholdDisplay ?? x.threshold}; ${x.passed ? "met" : "not met"})`), evidence: c.evidence.slice(0, 4).map(ref) })),
      behavior: p.behavior.map((b) => ({ dimension: b.title, verdict: b.verdict, confidence: b.confidence, summary: b.summary, evidence: b.evidence.slice(0, 4).map(ref) })),
      scoreEvidence: Object.fromEntries(Object.values(p.scores).map((s) => [s.key, s.evidence.slice(0, 4).map(ref)])),
      relationships: {
        observedLinks: p.relationships.edges.filter((e) => e.basis === "observed").length,
        inferredOnlyLinks: p.relationships.edges.filter((e) => e.basis === "inferred").length,
        notes: p.relationships.notes,
      },
      dataWarnings: p.quality.warnings,
      evidenceIndex: Object.fromEntries(Object.entries(evidence).map(([k, v]) => [k, v.label])),
    },
  };
}

const SYSTEM = `You explain on-chain wallet analytics that were computed by a deterministic engine. You are given an evidence pack: metrics (ids starting "M:"), behavioral findings, classifications, and an evidence index (ids "E1", "E2", …) that map to real transactions.

Write a concise intelligence report for an analyst.

Rules:
- Use only facts in the evidence pack. Do not invent trades, tokens, amounts, counterparties, wallet ownership, or profitability.
- Every paragraph must cite the ids it relies on in its "citations" array (metric ids like "M:winRate" or evidence ids like "E3"). Only cite ids that appear in the pack.
- Describe past behaviour only. Never predict what the wallet will do, and never present a score as a guarantee. Phrases such as "historically", "in the analysed period" are appropriate.
- Where a metric is unavailable or confidence is low or insufficient, say so plainly instead of filling the gap.
- Relationship links are not proof of common ownership; say so if you mention them.
- If dataMode is "demo", state in the headline that the data is synthetic demo data.
- Plain, precise language. No hype, no investment advice.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["headline", "sections", "caveats"],
  properties: {
    headline: { type: "string" },
    sections: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "paragraphs"],
        properties: {
          title: { type: "string" },
          paragraphs: {
            type: "array",
            items: { type: "object", additionalProperties: false, required: ["text", "citations"], properties: { text: { type: "string" }, citations: { type: "array", items: { type: "string" } } } },
          },
        },
      },
    },
    caveats: { type: "array", items: { type: "string" } },
  },
} as const;

/** Keep only paragraphs whose citations all exist in the pack (and that cite something). */
export function validateReport(raw: { headline: string; sections: { title: string; paragraphs: AiParagraph[] }[]; caveats: string[] }, valid: Set<string>) {
  let rejected = 0;
  const sections = raw.sections
    .map((s) => ({
      title: s.title,
      paragraphs: s.paragraphs.filter((p) => {
        const ok = p.citations.length > 0 && p.citations.every((c) => valid.has(c));
        if (!ok) rejected++;
        return ok;
      }),
    }))
    .filter((s) => s.paragraphs.length);
  return { headline: raw.headline, sections, caveats: raw.caveats, rejected };
}

export class AiUnavailableError extends Error {
  constructor(message: string, readonly code: "NOT_CONFIGURED" | "REFUSED" | "INVALID_OUTPUT" | "API_ERROR") {
    super(message);
  }
}

export function aiConfigured() {
  const c = dnaConfig();
  return Boolean(c.DNA_AI_ENABLED && c.ANTHROPIC_API_KEY);
}

export async function getCachedAiReport(p: DnaProfile): Promise<AiReport | null> {
  const row = await prisma.dnaAiReport.findUnique({ where: { chainId_address_profileGeneratedAt: { chainId: p.network.chainId, address: p.wallet, profileGeneratedAt: new Date(p.generatedAt * 1000) } } });
  return row ? (row.content as unknown as AiReport) : null;
}

/**
 * AI explanation layer. The deterministic profile stays the source of truth:
 * Claude only rewrites the evidence pack into prose, with citations that are
 * validated against the pack before anything is shown.
 */
export async function generateAiReport(p: DnaProfile, client?: Anthropic): Promise<AiReport> {
  const cfg = dnaConfig();
  if (!client && !aiConfigured()) throw new AiUnavailableError("AI explanations are not configured (set ANTHROPIC_API_KEY).", "NOT_CONFIGURED");
  const cached = await getCachedAiReport(p);
  if (cached) return cached;
  const { pack, evidence } = evidencePack(p);
  const anthropic = client ?? new Anthropic({ apiKey: cfg.ANTHROPIC_API_KEY });
  let res: Anthropic.Beta.BetaMessage;
  try {
    res = await anthropic.beta.messages.create({
      model: cfg.DNA_AI_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA as unknown as Record<string, unknown> } },
      messages: [{ role: "user", content: `Evidence pack (JSON):\n${JSON.stringify(pack)}` }],
    });
  } catch (e) {
    if (e instanceof Anthropic.APIError) throw new AiUnavailableError(`Claude API error ${e.status ?? ""}: ${e.message}`, "API_ERROR");
    throw new AiUnavailableError(`Claude API unreachable: ${(e as Error).message}`, "API_ERROR");
  }
  if (res.stop_reason === "refusal") throw new AiUnavailableError("The model declined to produce this report.", "REFUSED");
  const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  let parsed: { headline: string; sections: { title: string; paragraphs: AiParagraph[] }[]; caveats: string[] };
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new AiUnavailableError(res.stop_reason === "max_tokens" ? "Report was cut off." : "Model returned invalid JSON.", "INVALID_OUTPUT");
  }
  const valid = new Set([...Object.keys(pack.metrics), ...Object.keys(evidence)]);
  const v = validateReport(parsed, valid);
  const usedEvidence = Object.fromEntries(Object.entries(evidence).filter(([k]) => v.sections.some((s) => s.paragraphs.some((pp) => pp.citations.includes(k)))));
  const report: AiReport = { ...v, model: res.model, generatedAt: new Date().toISOString(), evidence: usedEvidence };
  await prisma.dnaAiReport.upsert({
    where: { chainId_address_profileGeneratedAt: { chainId: p.network.chainId, address: p.wallet, profileGeneratedAt: new Date(p.generatedAt * 1000) } },
    create: { chainId: p.network.chainId, address: p.wallet, profileGeneratedAt: new Date(p.generatedAt * 1000), model: res.model, content: report as unknown as Prisma.InputJsonValue },
    update: { model: res.model, content: report as unknown as Prisma.InputJsonValue },
  });
  return report;
}
