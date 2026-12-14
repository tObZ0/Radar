import { afterEach, describe, expect, it, vi } from "vitest";
import { BitcoinCoreSource, EsploraSource, MagicEdenMarket, ProviderError, Throttle, getBytes, request } from "../src";

afterEach(() => vi.unstubAllGlobals());

const res = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });

describe("request", () => {
  it("retries 429 then succeeds, honouring Retry-After", async () => {
    const f = vi.fn().mockResolvedValueOnce(res("slow down", 429, { "retry-after": "0" })).mockResolvedValueOnce(res({ ok: 1 }));
    vi.stubGlobal("fetch", f);
    const r = await request("https://x.test/a", { provider: "t", retries: 2 });
    expect(await r.json()).toEqual({ ok: 1 });
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("does not retry 404 and maps auth failures to NOT_CONFIGURED", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(res("no", 404)));
    await expect(request("https://x.test/a", { provider: "t" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(res("no", 401)));
    await expect(request("https://x.test/a", { provider: "t" })).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
  });
  it("retries when the connection drops while the body is being read", async () => {
    const broken = new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array([1, 2])); c.error(new TypeError("terminated")); } }));
    const f = vi.fn().mockResolvedValueOnce(broken).mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3])));
    vi.stubGlobal("fetch", f);
    expect(Array.from(await getBytes("https://x.test/raw", { provider: "t", retries: 1 }))).toEqual([1, 2, 3]);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("gives up after retries with a typed error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(res("down", 503)));
    await expect(request("https://x.test/a", { provider: "t", retries: 1 })).rejects.toBeInstanceOf(ProviderError);
  });
});

describe("Throttle", () => {
  it("bounds concurrency", async () => {
    const t = new Throttle(2, 0);
    let active = 0, peak = 0;
    await Promise.all(Array.from({ length: 6 }, () => t.run(async () => { active++; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 5)); active--; })));
    expect(peak).toBe(2);
  });
});

describe("EsploraSource", () => {
  it("reads prevouts with confirmation height and commit funder", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(res({ vin: [{ prevout: { scriptpubkey_address: "bc1qfunder" } }], vout: [{ scriptpubkey: "5120" + "11".repeat(32) }], status: { confirmed: true, block_height: 839990 } })));
    const p = await new EsploraSource("https://mempool.test/api").prevout("aa".repeat(32), 0);
    expect(p.height).toBe(839990);
    expect(p.fundingAddress).toBe("bc1qfunder");
    expect(p.scriptPubKey.length).toBe(34);
  });
});

describe("BitcoinCoreSource", () => {
  it("surfaces JSON-RPC errors returned with HTTP 500", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(res({ result: null, error: { code: -5, message: "No such mempool or blockchain transaction" } }, 500)));
    await expect(new BitcoinCoreSource("http://node.test").prevout("aa".repeat(32), 0)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("resolves the commit height via the block header", async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(res({ result: { blockhash: "bh", vout: [{ scriptPubKey: { hex: "0014" + "00".repeat(20) } }], vin: [{}] }, error: null }))
      .mockResolvedValueOnce(res({ result: { height: 123 }, error: null }));
    vi.stubGlobal("fetch", f);
    const p = await new BitcoinCoreSource("http://node.test", { user: "u", pass: "p" }).prevout("aa".repeat(32), 0);
    expect(p.height).toBe(123);
    expect(f.mock.calls[0]![1].headers.authorization).toMatch(/^Basic /);
  });
});

describe("MagicEdenMarket", () => {
  it("returns null for runes it does not list and never fills missing fields", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(res("missing", 404)));
    expect(await new MagicEdenMarket("https://me.test").quote({ id: "1:0", name: "X" })).toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(res({ floorUnitPrice: { value: "12.5" }, volume: { "1d": 1000 } })));
    const q = await new MagicEdenMarket("https://me.test").quote({ id: "1:0", name: "X" });
    expect(q).toMatchObject({ priceSats: 12.5, volume24hSats: 1000, marketCapSats: null, listings: null });
  });
});
