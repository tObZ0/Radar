/**
 * The analyst's answer format and the grounding check applied to it.
 *
 * The model submits its answer through the `submit_answer` tool. Every fact,
 * metric, transaction and wallet must cite the tool call it came from. Before
 * anything reaches the user, citations are checked against the actual tool
 * results: transaction ids and addresses that never appeared in retrieved data
 * are removed, so the analyst cannot surface an invented txid or wallet.
 */
import { z } from "zod";
import type { ToolOutcome } from "./tools";

const call = z.string().describe("The `call` id of the tool result this comes from, e.g. c2.");

export const AnswerSchema = z.object({
  answer: z.string().min(1),
  facts: z.array(z.object({ statement: z.string(), source_call: call })),
  interpretation: z.array(z.string()),
  metrics: z.array(z.object({ label: z.string(), value: z.string(), unit: z.string().nullable(), source_call: call })),
  transactions: z.array(z.object({ txid: z.string(), note: z.string(), source_call: call })),
  wallets: z.array(z.object({ address: z.string(), note: z.string(), source_call: call })),
  period: z.object({ from: z.string().nullable(), to: z.string().nullable(), description: z.string() }),
  unavailable: z.array(z.string()),
});
export type DraftAnswer = z.infer<typeof AnswerSchema>;

const s = (description: string) => ({ type: "string", description });
const obj = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const nul = (description: string) => ({ anyOf: [{ type: "string" }, { type: "null" }], description });
const callRef = s("The `call` id of the tool result this comes from, e.g. c2.");

export const SUBMIT_ANSWER_TOOL = {
  name: "submit_answer",
  description:
    "Deliver the final answer. Call exactly once, after retrieving data. Every fact, metric, transaction and wallet must cite the call id of the tool result that contains it. Put anything you could not retrieve in `unavailable`.",
  strict: true,
  input_schema: obj({
    answer: s("Direct answer to the question in 1-4 sentences. Plain prose; no markdown headings."),
    facts: { type: "array", items: obj({ statement: s("A statement read directly from tool data."), source_call: callRef }), description: "Observed facts only." },
    interpretation: { type: "array", items: { type: "string" }, description: "Inferences and judgements, each phrased as interpretation, not fact." },
    metrics: { type: "array", items: obj({ label: s("Metric name."), value: s("The value exactly as in the data, or computed from it."), unit: nul("Unit, e.g. holders, BTC, % or a rune symbol."), source_call: callRef }) },
    transactions: { type: "array", items: obj({ txid: s("64-hex txid copied from tool data."), note: s("Why it matters."), source_call: callRef }) },
    wallets: { type: "array", items: obj({ address: s("Address copied from tool data."), note: s("What it did. No identity claims."), source_call: callRef }) },
    period: obj({ from: nul("ISO time or block height the evidence starts at."), to: nul("ISO time or block height it ends at."), description: s("The time period the answer covers, in words.") }),
    unavailable: { type: "array", items: { type: "string" }, description: "Data the question needed that the platform could not provide." },
  }),
} as const;

export interface VerifiedAnswer {
  answer: string;
  facts: { statement: string; sourceCall: string }[];
  interpretation: string[];
  metrics: { label: string; value: string; unit: string | null; sourceCall: string; verbatim: boolean }[];
  transactions: { txid: string; note: string; sourceCall: string }[];
  wallets: { address: string; note: string; sourceCall: string }[];
  period: { from: string | null; to: string | null; description: string };
  unavailable: string[];
  sources: { call: string; tool: string; input: unknown; ok: boolean }[];
  /** Citations removed by the grounding check, so the UI can say so. */
  removed: { kind: "fact" | "metric" | "transaction" | "wallet" | "text"; value: string; reason: string }[];
}

const TXID = /\b[0-9a-fA-F]{64}\b/g;
// bech32/bech32m segwit addresses and base58 P2PKH/P2SH (mainnet, testnet, signet, regtest).
const ADDRESS = /\b(?:(?:bc|tb|bcrt)1[02-9ac-hj-np-z]{6,87}|[13mn2][1-9A-HJ-NP-Za-km-z]{25,34})\b/g;

const digits = (v: string) => v.replace(/[,_\s]/g, "");

export function verifyAnswer(draft: DraftAnswer, outcomes: ToolOutcome[]): VerifiedAnswer {
  const byCall = new Map(outcomes.filter((o) => o.ok).map((o) => [o.id, o.content]));
  const all = [...byCall.values()].join("\n");
  const allLower = all.toLowerCase();
  const removed: VerifiedAnswer["removed"] = [];
  const cited = (c: string) => byCall.get(c);

  const facts = draft.facts.filter((f) => {
    if (cited(f.source_call) !== undefined) return true;
    removed.push({ kind: "fact", value: f.statement, reason: `cites ${f.source_call}, which is not a successful tool call` });
    return false;
  });

  const metrics = draft.metrics.flatMap((m) => {
    const body = cited(m.source_call);
    if (body === undefined) {
      removed.push({ kind: "metric", value: `${m.label}: ${m.value}`, reason: `cites ${m.source_call}, which is not a successful tool call` });
      return [];
    }
    const v = digits(m.value);
    return [{ label: m.label, value: m.value, unit: m.unit, sourceCall: m.source_call, verbatim: v.length > 0 && body.includes(v) }];
  });

  const transactions = draft.transactions.flatMap((t) => {
    const txid = t.txid.trim().toLowerCase();
    const body = cited(t.source_call)?.toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(txid) || !body?.includes(txid)) {
      removed.push({ kind: "transaction", value: t.txid, reason: "not present in the cited data" });
      return [];
    }
    return [{ txid, note: t.note, sourceCall: t.source_call }];
  });

  const wallets = draft.wallets.flatMap((w) => {
    const address = w.address.trim();
    const body = cited(w.source_call);
    if (!body?.includes(address)) {
      removed.push({ kind: "wallet", value: w.address, reason: "not present in the cited data" });
      return [];
    }
    return [{ address, note: w.note, sourceCall: w.source_call }];
  });

  // Free text: strip txids and addresses that never appeared in any retrieved data.
  const scrub = (text: string) =>
    text
      .replace(TXID, (m) => (allLower.includes(m.toLowerCase()) ? m : (removed.push({ kind: "text", value: m, reason: "txid not in retrieved data" }), "[unverified txid removed]")))
      .replace(ADDRESS, (m) => (all.includes(m) ? m : (removed.push({ kind: "text", value: m, reason: "address not in retrieved data" }), "[unverified address removed]")));

  return {
    answer: scrub(draft.answer),
    facts: facts.map((f) => ({ statement: scrub(f.statement), sourceCall: f.source_call })),
    interpretation: draft.interpretation.map(scrub),
    metrics,
    transactions,
    wallets,
    period: draft.period,
    unavailable: draft.unavailable,
    sources: outcomes.map((o) => ({ call: o.id, tool: o.tool, input: o.input, ok: o.ok })),
    removed,
  };
}
