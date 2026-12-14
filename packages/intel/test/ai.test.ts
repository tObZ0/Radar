import { describe, expect, it } from "vitest";
import type { BetaMessage } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { analyze, executeTool, TOOLS, verifyAnswer, type AnalystClient, type DraftAnswer, type ToolOutcome } from "../src";

const TX_REAL = "a".repeat(64);
const TX_FAKE = "b".repeat(64);
const ADDR_REAL = "bc1pqqqsyqcyq5rqwzqfpg9scrgwpugpzysnzs23v9ccrydpk8qarc0sj9hjuh";
const ADDR_FAKE = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";

// Minimal stand-in for the Prisma client: just what index_status reads.
const fakeDb = {
  indexerState: { findUnique: async () => ({ id: "runes", network: "mainnet", mode: "window", startHeight: 100, height: 200, hash: "h", runeCount: 5, source: "esplora", lastError: null }) },
  block: { findUnique: async () => ({ height: 200, time: new Date("2026-12-14T00:00:00Z") }) },
} as never;

function msg(content: unknown[], stop_reason: string): BetaMessage {
  return { id: "m", type: "message", role: "assistant", model: "claude-opus-5-5", content, stop_reason, stop_sequence: null, usage: {} } as unknown as BetaMessage;
}
function scripted(turns: BetaMessage[]): AnalystClient & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    calls,
    beta: { messages: { create: async (p) => { calls.push(structuredClone(p)); const t = turns.shift(); if (!t) throw new Error("script exhausted"); return t; } } },
  };
}

const draft = (over: Partial<DraftAnswer> = {}): DraftAnswer => ({
  answer: "Answer.",
  facts: [],
  interpretation: [],
  metrics: [],
  transactions: [],
  wallets: [],
  period: { from: null, to: null, description: "latest indexed block" },
  unavailable: [],
  ...over,
});

const outcome = (id: string, data: unknown, ok = true): ToolOutcome => ({ id, tool: "t", input: {}, ok, content: JSON.stringify({ call: id, data }), ms: 1 });

describe("tool definitions", () => {
  it("are strict-compatible: every property required, no extra properties", () => {
    for (const t of TOOLS) {
      expect(t.input_schema.additionalProperties).toBe(false);
      expect(new Set(t.input_schema.required)).toEqual(new Set(Object.keys(t.input_schema.properties)));
    }
  });
  it("rejects invalid input and unknown tools without throwing", async () => {
    const bad = await executeTool("c1", "transaction", { txid: "nothex" }, fakeDb);
    expect(bad.ok).toBe(false);
    expect(JSON.parse(bad.content).error).toBe("INVALID_INPUT");
    const unknown = await executeTool("c2", "drop_tables", {}, fakeDb);
    expect(JSON.parse(unknown.content).error).toBe("UNKNOWN_TOOL");
  });
  it("runs index_status against the database and tags results with the call id", async () => {
    const r = await executeTool("c1", "index_status", {}, fakeDb);
    expect(r.ok).toBe(true);
    const body = JSON.parse(r.content);
    expect(body.call).toBe("c1");
    expect(body.data).toMatchObject({ indexed: true, mode: "window", height: 200 });
  });
});

describe("verifyAnswer (grounding)", () => {
  const outs = [outcome("c1", { txid: TX_REAL, owner: ADDR_REAL, holders: 1234 }), outcome("c2", null, false)];

  it("keeps citations present in the cited data and drops invented ones", () => {
    const v = verifyAnswer(
      draft({
        transactions: [{ txid: TX_REAL, note: "", source_call: "c1" }, { txid: TX_FAKE, note: "", source_call: "c1" }],
        wallets: [{ address: ADDR_REAL, note: "", source_call: "c1" }, { address: ADDR_FAKE, note: "", source_call: "c1" }],
        facts: [{ statement: "ok", source_call: "c1" }, { statement: "from failed call", source_call: "c2" }, { statement: "no call", source_call: "c9" }],
      }),
      outs,
    );
    expect(v.transactions.map((t) => t.txid)).toEqual([TX_REAL]);
    expect(v.wallets.map((w) => w.address)).toEqual([ADDR_REAL]);
    expect(v.facts.map((f) => f.statement)).toEqual(["ok"]);
    expect(v.removed.map((r) => r.kind).sort()).toEqual(["fact", "fact", "transaction", "wallet"]);
  });

  it("scrubs unretrieved txids and addresses from free text", () => {
    const v = verifyAnswer(draft({ answer: `Seen in ${TX_REAL} and ${TX_FAKE}; wallet ${ADDR_FAKE} and ${ADDR_REAL}.` }), outs);
    expect(v.answer).toContain(TX_REAL);
    expect(v.answer).toContain(ADDR_REAL);
    expect(v.answer).not.toContain(TX_FAKE);
    expect(v.answer).not.toContain(ADDR_FAKE);
  });

  it("marks metrics verbatim only when the value appears in the cited result", () => {
    const v = verifyAnswer(
      draft({ metrics: [{ label: "holders", value: "1,234", unit: "holders", source_call: "c1" }, { label: "share", value: "12.5", unit: "%", source_call: "c1" }, { label: "x", value: "1", unit: null, source_call: "c7" }] }),
      outs,
    );
    expect(v.metrics.map((m) => [m.label, m.verbatim])).toEqual([["holders", true], ["share", false]]);
  });
});

describe("analyze loop", () => {
  it("reports unavailable without a configured provider", async () => {
    const r = await analyze("q", { client: null, db: fakeDb });
    expect(r.status).toBe("unavailable");
  });

  it("retrieves data, returns tool results, then verifies the submitted answer", async () => {
    const client = scripted([
      msg([{ type: "tool_use", id: "tu1", name: "index_status", input: {} }], "tool_use"),
      msg(
        [{
          type: "tool_use", id: "tu2", name: "submit_answer",
          input: { ...draft({ answer: `Indexed to 200. See ${TX_FAKE}.`, metrics: [{ label: "height", value: "200", unit: null, source_call: "c1" }] }) },
        }],
        "tool_use",
      ),
    ]);
    const r = await analyze("How far is the index?", { client, db: fakeDb });
    expect(r.status).toBe("answered");
    if (r.status !== "answered") return;
    expect(r.answer.answer).not.toContain(TX_FAKE);
    expect(r.answer.metrics[0]).toMatchObject({ value: "200", verbatim: true });
    expect(r.answer.sources).toEqual([{ call: "c1", tool: "index_status", input: {}, ok: true }]);
    // Second request carried the tool result for tu1, with refusal fallbacks and auto tool choice.
    const second = client.calls[1] as { messages: { role: string; content: { type: string; tool_use_id: string }[] }[]; tool_choice: unknown; fallbacks: unknown; betas: string[] };
    expect(second.messages.at(-1)!.content[0]).toMatchObject({ type: "tool_result", tool_use_id: "tu1" });
    expect(second.tool_choice).toEqual({ type: "auto" });
    expect(second.fallbacks).toBe("default");
    expect(second.betas).toContain("server-side-fallback-2026-07-01");
  });

  it("rejects an answer submitted before any data was retrieved", async () => {
    const client = scripted([
      msg([{ type: "tool_use", id: "tu1", name: "submit_answer", input: draft() }], "tool_use"),
      msg([{ type: "tool_use", id: "tu2", name: "index_status", input: {} }], "tool_use"),
      msg([{ type: "tool_use", id: "tu3", name: "submit_answer", input: draft() }], "tool_use"),
    ]);
    const r = await analyze("q", { client, db: fakeDb });
    expect(r.status).toBe("answered");
    const second = client.calls[1] as { messages: { content: { is_error?: boolean }[] }[] };
    expect(second.messages.at(-1)!.content[0]!.is_error).toBe(true);
  });

  it("surfaces refusals and failures instead of inventing an answer", async () => {
    expect((await analyze("q", { client: scripted([msg([], "refusal")]), db: fakeDb })).status).toBe("refused");
    const prose = scripted([msg([{ type: "text", text: "I think..." }], "end_turn"), msg([{ type: "text", text: "Still prose." }], "end_turn")]);
    expect((await analyze("q", { client: prose, db: fakeDb })).status).toBe("error");
  });
});
