/**
 * Deterministic answers when no language model is configured. Routes the question to the same
 * read-only tools by pattern and reports what they return, labelled as a direct data summary.
 */
import type { EvidenceRef } from "../intel/detectors";
import { runTool, type ToolName, type Toolset } from "./tools";
import type { ChatAnswer, ToolCallRecord } from "./llm";

type Plan = { tool: ToolName; input: Record<string, unknown> }[];

export function planForQuestion(q: string): Plan {
  const s = q.trim();
  const txid = s.match(/\b[0-9a-fA-F]{64}\b/)?.[0];
  const inscription = s.match(/\b[0-9a-fA-F]{64}i\d+\b/)?.[0];
  const runeId = s.match(/\b\d{6,7}:\d{1,6}\b/)?.[0];
  const runeName = s.match(/\b[A-Z]{2,}(?:[•.][A-Z]+)+\b/)?.[0] ?? s.match(/\b[A-Z]{4,28}\b/)?.[0];
  const address = s.match(/\b(bc1[02-9ac-hj-np-z]{11,87}|[13][1-9A-HJ-NP-Za-km-z]{25,34})\b/)?.[0];
  const height = s.match(/\bblock\s+#?(\d{1,7})\b/i)?.[1];
  const lower = s.toLowerCase();

  if (inscription) return [{ tool: "get_inscription", input: { id: inscription } }];
  if (txid) return [{ tool: "get_transaction", input: { txid } }];
  if (address) return [{ tool: "address_activity", input: { address } }];
  if (height) return [{ tool: "get_block", input: { block: height } }];
  if (runeId) return [{ tool: "get_rune", input: { query: runeId } }];
  if (runeName && /rune|mint|etch|holder|supply/i.test(lower + " rune")) return [{ tool: "get_rune", input: { query: runeName } }];
  if (/etch/.test(lower)) return [{ tool: "recent_etchings", input: { limit: 10 } }];
  if (/unusual|anomal|strange|notable|interesting|alert/.test(lower) && /mint/.test(lower)) return [{ tool: "rune_activity", input: { window_blocks: 6, limit: 10 } }, { tool: "recent_events", input: { limit: 10, min_score: 50 } }];
  if (/rune|mint|burn/.test(lower)) return [{ tool: "rune_activity", input: { window_blocks: 12, limit: 10 } }, { tool: "recent_etchings", input: { limit: 5 } }];
  if (/inscri|ordinal|brc/.test(lower)) return [{ tool: "recent_inscriptions", input: { limit: 10 } }];
  if (/wallet|whale|large|movement|transfer/.test(lower)) return [{ tool: "notable_movements", input: { limit: 10 } }];
  if (/fee|mempool|hashrate|difficulty|block/.test(lower)) return [{ tool: "network_status", input: {} }, { tool: "recent_blocks", input: { limit: 5 } }];
  return [{ tool: "network_status", input: {} }, { tool: "recent_events", input: { limit: 8, min_score: 50 } }];
}

export async function fallbackAnswer(question: string, toolset: Toolset): Promise<ChatAnswer> {
  const plan = planForQuestion(question);
  const calls: ToolCallRecord[] = [];
  const sections: string[] = [];
  for (const step of plan) {
    try {
      const r = await runTool(toolset, step.tool, step.input);
      calls.push({ name: step.tool, input: step.input, ok: true, evidence: r.evidence });
      sections.push(`**${step.tool.replace(/_/g, " ")}**\n\n\`\`\`json\n${JSON.stringify(r.data, null, 2).slice(0, 4000)}\n\`\`\``);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      calls.push({ name: step.tool, input: step.input, ok: false, error: msg, evidence: [] });
      sections.push(`**${step.tool.replace(/_/g, " ")}**: unavailable (${msg})`);
    }
  }
  const evidence: EvidenceRef[] = calls.flatMap((c) => c.evidence);
  const text = [
    "_No language model is configured, so Scribe cannot interpret this question. Below is the data its tools returned. Set `ANTHROPIC_API_KEY` to enable written answers._",
    ...sections,
  ].join("\n\n");
  return { text, toolCalls: calls, evidence, model: "none (direct data)", stopReason: null, usage: { input: 0, output: 0 } };
}
