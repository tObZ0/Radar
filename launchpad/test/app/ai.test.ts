import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Runs the real SDK call against a local stand-in for the API, so the request and every
// response path are exercised without a key or network access.
let server: Server, reply: { status: number; body: unknown }, seen: { headers: IncomingMessage["headers"]; body: Record<string, any> }[] = [];
const good = {
  reply: "Here is a draft.",
  suggestion: { name: "Orchard Signal", symbol: "orch$", description: "Soil sensors and shared data for small orchards, run by growers.", launchType: "taxed", quote: "NOPE", buyTaxPct: 9, sellTaxPct: 0, walletLimitShares: 40, reasons: { naming: "a", launchType: "b", tax: "c" } },
};
const message = (text: string, stop_reason = "end_turn") => ({ id: "msg_1", type: "message", role: "assistant", model: "x", content: [{ type: "text", text }], stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
beforeAll(async () => {
  server = createServer((req, res) => { let b = ""; req.on("data", (d) => { b += d; }); req.on("end", () => { seen.push({ headers: req.headers, body: JSON.parse(b) }); res.writeHead(reply.status, { "content-type": "application/json", "x-should-retry": "false" }); res.end(JSON.stringify(reply.body)); }); });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  vi.stubEnv("ANTHROPIC_BASE_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key"); vi.stubEnv("CHAIN_MODE", "demo"); vi.stubEnv("NO_PROXY", "127.0.0.1");
});
afterAll(() => { server.close(); vi.unstubAllEnvs(); });
beforeEach(() => { seen = []; vi.spyOn(console, "error").mockImplementation(() => {}); });
const ask = async (...m: string[]) => (await import("@/server/ai")).assist(m.map((content, i) => ({ role: i % 2 ? "assistant" : "user", content }) as const), { name: "Old Name" });

describe("launch assistant", () => {
  it("sends the conversation and draft, and forces the answer into launch limits", async () => {
    reply = { status: 200, body: message(JSON.stringify(good)) };
    const r = await ask("Sensors for orchards", "Draft one", "Lower the tax");
    expect(r.source).toBe("model");
    expect(r.suggestion).toMatchObject({ name: "Orchard Signal", symbol: "ORCH", quote: "OKB", buyTaxPct: 5, sellTaxPct: 1, walletLimitShares: 0 });
    const { headers, body } = seen[0];
    expect(headers.authorization).toBe("Bearer test-key");
    expect(body.messages).toHaveLength(3);
    expect(body.messages[2].content).toContain("Lower the tax"); expect(body.messages[2].content).toContain("Old Name");
    expect(body.output_config.format.type).toBe("json_schema");
    expect(body.fallbacks).toBe("default"); expect(String(headers["anthropic-beta"])).toContain("server-side-fallback");
  });
  it.each([
    ["a refusal", { status: 200, body: message("", "refusal") }, 422],
    ["a cut-off answer", { status: 200, body: message("{", "max_tokens") }, 502],
    ["text that is not the agreed format", { status: 200, body: message("hello") }, 502],
    ["a bad key", { status: 401, body: { type: "error", error: { type: "authentication_error", message: "secret detail" } } }, 503],
    ["a rate limit", { status: 429, body: { type: "error", error: { type: "rate_limit_error", message: "x" } } }, 503],
    ["an outage", { status: 500, body: { type: "error", error: { type: "api_error", message: "x" } } }, 502],
  ])("turns %s into a plain message", async (_n, r, status) => {
    reply = r;
    const e = await ask("Sensors for orchards").then(() => null, (x) => x);
    expect(e.status).toBe(status); expect(e.message).not.toMatch(/secret|key|json/i);
  });
});
