/**
 * Read-only retrieval tools exposed to the model. Schemas live here; implementations are
 * supplied by the host (the web app reads the database and providers). No tool can move funds,
 * publish, or change configuration.
 */
import { z } from "zod";
import type { EvidenceRef } from "../intel/detectors";

export type ToolResult = { data: unknown; evidence: EvidenceRef[] };

export const toolInputs = {
  network_status: z.object({}).strict(),
  recent_blocks: z.object({ limit: z.number().int().min(1).max(15).optional() }).strict(),
  get_block: z.object({ block: z.string().min(1).max(80) }).strict(),
  get_transaction: z.object({ txid: z.string().regex(/^[0-9a-fA-F]{64}$/) }).strict(),
  rune_activity: z.object({ window_blocks: z.number().int().min(1).max(1000).optional(), limit: z.number().int().min(1).max(25).optional() }).strict(),
  recent_etchings: z.object({ limit: z.number().int().min(1).max(30).optional() }).strict(),
  get_rune: z.object({ query: z.string().min(1).max(64) }).strict(),
  recent_events: z.object({ limit: z.number().int().min(1).max(30).optional(), min_score: z.number().int().min(0).max(100).optional() }).strict(),
  recent_inscriptions: z.object({ limit: z.number().int().min(1).max(30).optional(), content_type: z.string().max(80).optional(), protocol: z.string().max(20).optional() }).strict(),
  get_inscription: z.object({ id: z.string().min(1).max(80) }).strict(),
  notable_movements: z.object({ limit: z.number().int().min(1).max(20).optional() }).strict(),
  address_activity: z.object({ address: z.string().min(14).max(100) }).strict(),
} as const;

export type ToolName = keyof typeof toolInputs;
export type Toolset = { [K in ToolName]: (input: z.infer<(typeof toolInputs)[K]>) => Promise<ToolResult> };

export const TOOL_DESCRIPTIONS: Record<ToolName, { description: string; properties: Record<string, unknown>; required?: string[] }> = {
  network_status: { description: "Current Bitcoin network state: chain tip, latest indexed block, fee estimates, mempool size, difficulty adjustment progress and hashrate, plus Scribe's indexing position.", properties: {} },
  recent_blocks: { description: "The most recent blocks indexed by Scribe with transaction counts, fees, mining pool, rune and inscription counts.", properties: { limit: { type: "integer", minimum: 1, maximum: 15 } } },
  get_block: { description: "One block by height or hash, including rune and inscription activity Scribe decoded from it.", properties: { block: { type: "string", description: "Block height or 64-hex block hash" } }, required: ["block"] },
  get_transaction: { description: "Fetch and decode a Bitcoin transaction: inputs/outputs, confirmation status, any runestone (etching, mint, edicts, cenotaph) and any inscription envelopes.", properties: { txid: { type: "string", description: "64-hex transaction id" } }, required: ["txid"] },
  rune_activity: { description: "Rune activity aggregated over the last N indexed blocks: most-minted runes, transfers, burns, cenotaphs, and the change against the previous equal window.", properties: { window_blocks: { type: "integer", minimum: 1, maximum: 1000 }, limit: { type: "integer", minimum: 1, maximum: 25 } } },
  recent_etchings: { description: "Most recently etched runes observed by Scribe, with terms and premine.", properties: { limit: { type: "integer", minimum: 1, maximum: 30 } } },
  get_rune: { description: "A rune by name (spacers optional) or id (block:tx): etching metadata, activity Scribe observed, and supply/holders from a protocol indexer when configured.", properties: { query: { type: "string" } }, required: ["query"] },
  recent_events: { description: "Events Scribe's detectors flagged recently (unusual mints, burns, large transfers, fee spikes, etc.) with significance scores and evidence.", properties: { limit: { type: "integer", minimum: 1, maximum: 30 }, min_score: { type: "integer", minimum: 0, maximum: 100 } } },
  recent_inscriptions: { description: "Recently revealed inscriptions decoded by Scribe, with content type breakdown. Optional filters.", properties: { limit: { type: "integer", minimum: 1, maximum: 30 }, content_type: { type: "string" }, protocol: { type: "string", description: "e.g. brc-20" } } },
  get_inscription: { description: "One inscription by id (<txid>i<index>) or number (number needs a protocol indexer).", properties: { id: { type: "string" } }, required: ["id"] },
  notable_movements: { description: "Large-value transfers, consolidations and fan-outs Scribe found in recent blocks.", properties: { limit: { type: "integer", minimum: 1, maximum: 20 } } },
  address_activity: { description: "Confirmed balance, transaction count and recent transactions for a Bitcoin address.", properties: { address: { type: "string" } }, required: ["address"] },
};

/** Tool definitions in Messages API shape (strict schemas). */
export function toolDefinitions() {
  return (Object.keys(TOOL_DESCRIPTIONS) as ToolName[]).map((name) => {
    const d = TOOL_DESCRIPTIONS[name];
    return {
      name,
      description: d.description,
      input_schema: { type: "object" as const, properties: d.properties, required: d.required ?? [], additionalProperties: false },
    };
  });
}

export async function runTool(toolset: Toolset, name: string, input: unknown): Promise<ToolResult> {
  if (!(name in toolInputs)) throw new Error(`unknown tool ${name}`);
  const parsed = toolInputs[name as ToolName].safeParse(input ?? {});
  if (!parsed.success) throw new Error(`invalid input for ${name}: ${parsed.error.issues.map((i) => i.message).join(", ")}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (toolset[name as ToolName] as (i: any) => Promise<ToolResult>)(parsed.data);
}
