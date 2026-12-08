import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AlchemyHistorySource,
  buildProfile,
  DefiLlamaPriceSource,
  DEMO_NETWORK,
  DEMO_WALLETS,
  DemoHistorySource,
  DemoPriceSource,
  ExplorerHistorySource,
  generateDemoHistory,
  priceKey,
  type NetworkContext,
} from "../src/index";

const ETH: NetworkContext = { chainId: 1, slug: "ethereum", name: "Ethereum", nativeSymbol: "ETH", stablecoins: [], explorerUrl: "" };
const W = "0x1111111111111111111111111111111111111111";

afterEach(() => vi.unstubAllGlobals());

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("DefiLlama price source", () => {
  it("batches historical requests and matches prices within ±6h", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      const coins = JSON.parse(decodeURIComponent(new URL(url).searchParams.get("coins")!)) as Record<string, number[]>;
      return jsonResponse({ coins: Object.fromEntries(Object.entries(coins).map(([k, ts]) => [k, { prices: ts.map((t) => ({ timestamp: t + 60, price: k.includes("coingecko") ? 2000 : 1.5 })) }])) });
    });
    const s = new DefiLlamaPriceSource("https://coins.test", 2);
    const r = await s.historical(
      [
        { asset: "native", timestamp: 1_700_000_000 },
        { asset: "0xabc", timestamp: 1_700_000_000 },
        { asset: "0xabc", timestamp: 1_700_100_000 },
      ],
      ETH,
    );
    expect(calls.length).toBe(2);
    expect(calls[0]).toContain("batchHistorical");
    expect(r.get(priceKey("native", 1_700_000_000))!.usd).toBe(2000);
    expect(r.get(priceKey("0xabc", 1_700_100_000))!.usd).toBe(1.5);
  });

  it("returns nothing for unsupported networks instead of guessing", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("should not be called");
    });
    const r = await new DefiLlamaPriceSource().historical([{ asset: "native", timestamp: 1 }], { ...ETH, chainId: 4663 });
    expect(r.size).toBe(0);
  });
});

describe("Explorer history source", () => {
  it("paginates, reports truncation and trims to a consistent window", async () => {
    let page = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      const u = new URL(url);
      if (u.pathname.endsWith("/transactions")) {
        page++;
        const base = 1_700_000_000 - page * 1000;
        return jsonResponse({
          items: [0, 1].map((i) => ({ hash: "0x" + (page * 10 + i).toString(16).padStart(64, "0"), block_number: 1, timestamp: new Date((base - i * 100) * 1000).toISOString(), from: { hash: W }, to: { hash: "0x2222222222222222222222222222222222222222" }, value: "1", status: "ok", method: null, created_contract: null })),
          next_page_params: { page: page + 1 },
        });
      }
      if (u.pathname.endsWith("/token-transfers")) return jsonResponse({ items: [{ transaction_hash: "0x" + "f".repeat(64), timestamp: new Date(1_600_000_000 * 1000).toISOString(), token: { address: "0x3333333333333333333333333333333333333333", symbol: "OLD", decimals: "18" }, from: { hash: W }, to: { hash: "0x4444444444444444444444444444444444444444" }, total: { value: "1" } }], next_page_params: null });
      return jsonResponse({ items: [], next_page_params: null });
    });
    const src = new ExplorerHistorySource({});
    const h = await src.fetch(W, ETH, { maxPages: 2 });
    expect(h.coverage.complete).toBe(false);
    expect(h.coverage.truncated.txs).toBe(true);
    expect(h.txs).toHaveLength(4);
    // the old token transfer falls before the truncated tx window and is trimmed
    expect(h.tokenTransfers).toHaveLength(0);
    expect(h.coverage.providers).toContain("blockscout:ethereum");
  });
});

describe("Alchemy history source", () => {
  it("maps external, internal and erc20 transfers", async () => {
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      const dir = body.params[0].fromAddress ? "out" : "in";
      const transfers =
        dir === "out"
          ? [{ hash: "0xaa", blockNum: "0x10", from: W, to: "0x2222222222222222222222222222222222222222", category: "external", asset: "ETH", uniqueId: "a", rawContract: { value: "0xde0b6b3a7640000", address: null, decimal: "0x12" }, metadata: { blockTimestamp: "2024-01-01T00:00:00.000Z" } }]
          : [
              { hash: "0xaa", blockNum: "0x10", from: "0x3333333333333333333333333333333333333333", to: W, category: "erc20", asset: "TKN", uniqueId: "b", rawContract: { value: "0x64", address: "0x5555555555555555555555555555555555555555", decimal: "0x12" }, metadata: { blockTimestamp: "2024-01-01T00:00:00.000Z" } },
              { hash: "0xbb", blockNum: "0x11", from: "0x2222222222222222222222222222222222222222", to: W, category: "internal", asset: "ETH", uniqueId: "c", rawContract: { value: "0x01", address: null, decimal: "0x12" }, metadata: { blockTimestamp: "2024-01-02T00:00:00.000Z" } },
            ];
      return jsonResponse({ jsonrpc: "2.0", id: 1, result: { transfers } });
    });
    const h = await new AlchemyHistorySource("k").fetch(W, ETH);
    expect(h.txs[0]!.value).toBe("1000000000000000000");
    expect(h.tokenTransfers[0]!.decimals).toBe(18);
    expect(h.tokenTransfers[0]!.value).toBe("100");
    expect(h.internalTransfers).toHaveLength(1);
    expect(h.coverage.complete).toBe(true);
  });
});

describe("Demo source", () => {
  const now = 1_765_000_000;
  it("is deterministic, flagged as demo and never on a live network", async () => {
    const a = generateDemoHistory(DEMO_WALLETS[0]!.address, now);
    const b = generateDemoHistory(DEMO_WALLETS[0]!.address, now);
    expect(a.txs.map((t) => t.hash)).toEqual(b.txs.map((t) => t.hash));
    expect(a.network.demo).toBe(true);
    expect(new DemoHistorySource().supports(ETH)).toBe(false);
    const p = await buildProfile(a, new DemoPriceSource(() => now), { now });
    expect(p.dataMode).toBe("demo");
  });

  it("produces the intended persona classifications", async () => {
    const hs = new DemoHistorySource(() => now);
    const ps = new DemoPriceSource(() => now);
    const labels = async (i: number) => (await buildProfile(await hs.fetch(DEMO_WALLETS[i]!.address, DEMO_NETWORK), ps, { now })).classifications.map((c) => c.key);
    expect(await labels(0)).toContain("smart-money-candidate");
    expect(await labels(5)).toContain("high-frequency-trader");
    expect(await labels(8)).toContain("low-activity");
  });

  it("links cluster wallets through observed and inferred signals", async () => {
    const hs = new DemoHistorySource(() => now);
    const [lead, member] = DEMO_WALLETS;
    const h = await hs.fetch(lead!.address, DEMO_NETWORK);
    const p = await buildProfile(h, new DemoPriceSource(() => now), { now, neighbors: [await hs.neighbor(member!.address)] });
    const edge = p.relationships.edges.find((e) => e.target === member!.address)!;
    expect(edge.basis).toBe("observed");
    const types = edge.signals.map((s) => s.type);
    expect(types).toContain("direct-transfer");
    expect(types).toContain("shared-funder");
    expect(types).toContain("timing-similarity");
    expect(edge.signals.find((s) => s.type === "shared-funder")!.basis).toBe("inferred");
  });
});
