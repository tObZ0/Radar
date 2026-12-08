import { getChain } from "@radar/chains";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildProfile,
  CompositePriceSource,
  DEMO_WALLETS,
  DemoPriceSource,
  GeckoTerminalVolumeSource,
  generateDemoHistory,
  getJson,
  GoldRushHistorySource,
  MoralisHistorySource,
  type NetworkContext,
  type PricePoint,
  type PriceSource,
  type VolumeSource,
  volumeKey,
} from "../src/index";
import { dnaConfig } from "../src/server/config";
import { historySourceFor } from "../src/server/history";
import { listNetworks, toNetworkContext } from "../src/server/networks";

/*
 * Provider adapters tested against fixtures shaped like the providers'
 * documented responses. fetch is stubbed in every test: nothing here touches
 * the network.
 */

const ETH: NetworkContext = { chainId: 1, slug: "ethereum", name: "Ethereum", nativeSymbol: "ETH", stablecoins: [], explorerUrl: "" };
const UNSUPPORTED: NetworkContext = { ...ETH, chainId: 4663, slug: "robinhood", name: "Robinhood Chain" };
const W = "0x1111111111111111111111111111111111111111";
const OTHER = "0x2222222222222222222222222222222222222222";
const ROUTER = "0x3333333333333333333333333333333333333333";
const POOL = "0x4444444444444444444444444444444444444444";
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const PEPE = "0x6982508145454ce325ddbe47a25d4ec3d2311933";
const NFT = "0xbc4ca0eda7647a8ab7c2061c2e118a18a936f13d";
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const topic = (a: string) => "0x" + "0".repeat(24) + a.slice(2);
const hash = (n: number) => "0x" + n.toString(16).padStart(64, "0");

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const noSleep = async () => {};

type Handler = (url: URL, init?: RequestInit) => Response | Promise<Response>;
function stubFetch(handler: Handler) {
  const calls: { url: URL; headers: Record<string, string> }[] = [];
  vi.stubGlobal("fetch", async (u: string, init?: RequestInit) => {
    const url = new URL(u);
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    return handler(url, init);
  });
  return calls;
}

/* ───────────────────────────── shared HTTP helper */

describe("getJson", () => {
  it("backs off on 429 using Retry-After, then succeeds", async () => {
    let n = 0;
    stubFetch(() => (++n < 3 ? json({ status: { error_code: 429 } }, 429, { "retry-after": "2" }) : json({ ok: true })));
    const waits: number[] = [];
    const r = await getJson<{ ok: boolean }>("https://x.test/a", { provider: "x", sleep: async (ms) => void waits.push(ms) });
    expect(r).toEqual({ ok: true });
    expect(waits).toEqual([2000, 2000]);
  });

  it("gives up after the retry budget with a RATE_LIMITED error", async () => {
    stubFetch(() => json({}, 429));
    const waits: number[] = [];
    await expect(getJson("https://x.test/a", { provider: "x", retries: 2, backoffMs: 100, sleep: async (ms) => void waits.push(ms) })).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(waits).toEqual([100, 200]);
  });

  it("maps auth failures and not-found without retrying", async () => {
    let calls = 0;
    stubFetch((u) => {
      calls++;
      return json({}, u.pathname === "/auth" ? 401 : 404);
    });
    await expect(getJson("https://x.test/auth", { provider: "x", sleep: noSleep })).rejects.toMatchObject({ code: "PROVIDER_NOT_CONFIGURED" });
    expect(await getJson("https://x.test/missing", { provider: "x", notFound: [404], sleep: noSleep })).toBeNull();
    expect(calls).toBe(2);
  });
});

/* ───────────────────────────── GeckoTerminal */

const DAY = 86_400;
const D0 = 19_700 * DAY; // entry day (UTC midnight)
const ENTRY = D0 + 5 * 3600;
const NOW = D0 + 60 * DAY;

/** Pools endpoint fixture (GeckoTerminal /networks/{net}/tokens/{addr}/pools). */
const poolsFixture = (pool: string) => ({
  data: [
    {
      id: `eth_${pool}`,
      type: "pool",
      attributes: { address: pool, name: "PEPE / WETH", pool_created_at: "2023-04-14T17:52:35Z", reserve_in_usd: "28543210.1234", volume_usd: { h24: "4123456.78" } },
      relationships: { base_token: { data: { id: `eth_${PEPE}`, type: "token" } }, quote_token: { data: { id: "eth_0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", type: "token" } }, dex: { data: { id: "uniswap_v2", type: "dex" } } },
    },
    { id: "eth_0x5555555555555555555555555555555555555555", type: "pool", attributes: { address: "0x5555555555555555555555555555555555555555", reserve_in_usd: "1000.0" } },
  ],
});

/** OHLCV fixture: [timestamp, open, high, low, close, volume_usd], newest first. Days without trades are omitted. */
function ohlcvFixture(volumes: Record<number, number>) {
  const list = Object.entries(volumes)
    .map(([d, v]) => [D0 + Number(d) * DAY, 1e-6, 1.2e-6, 0.9e-6, 1.1e-6, v] as [number, number, number, number, number, number])
    .sort((a, b) => b[0] - a[0]);
  return { data: { id: "c2b4d0f2-ohlcv", type: "ohlcv_request_response", attributes: { ohlcv_list: list } }, meta: { base: { address: PEPE, symbol: "PEPE" }, quote: { symbol: "WETH" } } };
}

function geckoServer(opts: { pools?: Record<string, string | null | 404>; volumes?: Record<number, number>; fail?: (u: URL, n: number) => Response | null } = {}) {
  let n = 0;
  return stubFetch((u) => {
    n++;
    const f = opts.fail?.(u, n);
    if (f) return f;
    const m = u.pathname.match(/\/networks\/(\w+)\/tokens\/(0x[0-9a-f]+)\/pools$/);
    if (m) {
      const p = opts.pools?.[m[2]!];
      if (p === 404) return json({ errors: [{ status: "404", title: "Not Found" }] }, 404);
      return json(p ? poolsFixture(p) : { data: [] });
    }
    if (/\/pools\/0x[0-9a-f]+\/ohlcv\/day$/.test(u.pathname)) return json(ohlcvFixture(opts.volumes ?? {}));
    return json({}, 404);
  });
}

// 7 days before entry: 100/day = 700. Entry day + 6 after: 200/day with one day missing = 1200.
const VOLUMES: Record<number, number> = { [-8]: 999, [-7]: 100, [-6]: 100, [-5]: 100, [-4]: 100, [-3]: 100, [-2]: 100, [-1]: 100, 0: 200, 1: 200, 2: 200, 3: 200, 4: 200, 6: 200, 7: 999 };

describe("GeckoTerminal volume source", () => {
  const gt = (extra: Partial<ConstructorParameters<typeof GeckoTerminalVolumeSource>[0]> = {}) => new GeckoTerminalVolumeSource({ base: "https://gt.test/api/v2", minIntervalMs: 0, now: () => NOW, sleep: noSleep, ...extra });

  it("finds the top pool and returns the 7d-after / 7d-before volume ratio", async () => {
    const calls = geckoServer({ pools: { [PEPE]: POOL }, volumes: VOLUMES });
    const r = await gt().volumeChange([{ asset: PEPE, timestamp: ENTRY }], ETH);
    expect(r.get(volumeKey(PEPE, ENTRY))).toBeCloseTo(1200 / 700, 10);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.url.pathname).toBe(`/api/v2/networks/eth/tokens/${PEPE}/pools`);
    const ohlcv = calls[1]!.url;
    expect(ohlcv.pathname).toBe(`/api/v2/networks/eth/pools/${POOL}/ohlcv/day`);
    expect(Number(ohlcv.searchParams.get("before_timestamp"))).toBe(D0 + 7 * DAY);
    expect(Number(ohlcv.searchParams.get("limit"))).toBe(14);
  });

  it("maps chain ids to GeckoTerminal network slugs", async () => {
    const calls = geckoServer({ pools: {} });
    for (const [chainId, slug] of [[8453, "base"], [137, "polygon_pos"], [43114, "avax"], [56, "bsc"]] as const) await gt().volumeChange([{ asset: PEPE, timestamp: ENTRY }], { ...ETH, chainId });
    expect(calls.map((c) => c.url.pathname.split("/")[4])).toEqual(["base", "polygon_pos", "avax", "bsc"]);
  });

  it("caches pools and candles: a second call for the same token does not refetch", async () => {
    const calls = geckoServer({ pools: { [PEPE]: POOL }, volumes: VOLUMES });
    const s = gt();
    await s.volumeChange([{ asset: PEPE, timestamp: ENTRY }], ETH);
    const r = await s.volumeChange([{ asset: PEPE, timestamp: ENTRY + 60 }], ETH);
    expect(r.size).toBe(1);
    expect(calls).toHaveLength(2);
  });

  it("returns nothing (not zero) when data is missing", async () => {
    const OTHER_TOKEN = "0x7777777777777777777777777777777777777777";
    const UNKNOWN = "0x8888888888888888888888888888888888888888";
    geckoServer({ pools: { [PEPE]: POOL, [OTHER_TOKEN]: null, [UNKNOWN]: 404 }, volumes: { 0: 500, 1: 500 } });
    const s = gt();
    const reqs = [
      { asset: PEPE, timestamp: ENTRY }, // no volume in the 7 days before -> ratio undefined
      { asset: OTHER_TOKEN, timestamp: ENTRY }, // no pools
      { asset: UNKNOWN, timestamp: ENTRY }, // token unknown to GeckoTerminal (404)
      { asset: "native", timestamp: ENTRY },
    ];
    const m = await s.measure(reqs, ETH);
    expect(m.values.size).toBe(0);
    expect([...m.missing].sort()).toEqual([volumeKey(PEPE, ENTRY), volumeKey(OTHER_TOKEN, ENTRY), volumeKey(UNKNOWN, ENTRY)].sort());
  });

  it("skips entries whose 7-day after window has not elapsed, and unsupported networks, without requests", async () => {
    const calls = geckoServer({ pools: { [PEPE]: POOL }, volumes: VOLUMES });
    const m = await gt({ now: () => ENTRY + 3 * DAY }).measure([{ asset: PEPE, timestamp: ENTRY }], ETH);
    expect(m.values.size + m.missing.size).toBe(0);
    expect((await gt().volumeChange([{ asset: PEPE, timestamp: ENTRY }], UNSUPPORTED)).size).toBe(0);
    expect(calls).toHaveLength(0);
  });

  it("backs off on 429 and spaces requests through a serial queue", async () => {
    const calls = geckoServer({ pools: { [PEPE]: POOL }, volumes: VOLUMES, fail: (_u, n) => (n === 1 ? json({ status: { error_code: 429, error_message: "You've exceeded the Rate Limit" } }, 429) : null) });
    const waits: number[] = [];
    const s = gt({ minIntervalMs: 2_100, sleep: async (ms) => void waits.push(ms), http: { backoffMs: 1_000 } });
    const [a, b] = await Promise.all([s.volumeChange([{ asset: PEPE, timestamp: ENTRY }], ETH), s.volumeChange([{ asset: PEPE, timestamp: ENTRY + 1 }], ETH)]);
    expect(a.size).toBe(1);
    expect(b.size).toBe(1);
    expect(calls).toHaveLength(3); // 429, pools, ohlcv: the concurrent call reused both caches
    expect(waits[0]).toBe(1_000); // backoff after the 429
    expect(waits.slice(1).every((w) => w > 1_000 && w <= 2_100)).toBe(true); // spacing between queued requests
  });

  it("a persistent rate limit ends the call without fabricating values or confirmed misses", async () => {
    geckoServer({ fail: () => json({}, 429) });
    const m = await gt({ http: { retries: 1 } }).measure([{ asset: PEPE, timestamp: ENTRY }, { asset: USDC, timestamp: ENTRY }], ETH);
    expect(m.values.size).toBe(0);
    expect(m.missing.size).toBe(0);
  });

  it("caps the number of tokens looked up per call", async () => {
    const calls = geckoServer({ pools: {} });
    await gt({ maxTokens: 1 }).volumeChange([{ asset: PEPE, timestamp: ENTRY }, { asset: USDC, timestamp: ENTRY }], ETH);
    expect(calls).toHaveLength(1);
  });
});

/* ───────────────────────────── Composite price source */

describe("CompositePriceSource", () => {
  const prices: PriceSource = {
    name: "fake-prices",
    historical: async () => new Map<string, PricePoint>([["x", { usd: 1, source: "fake-prices", timestamp: 0 }]]),
    current: async () => new Map<string, PricePoint>([["y", { usd: 2, source: "fake-prices", timestamp: 0 }]]),
    firstRecorded: async () => new Map([["z", 3]]),
  };
  const volume: VolumeSource = { name: "fake-volume", volumeChange: async (reqs) => new Map(reqs.map((r) => [volumeKey(r.asset, r.timestamp), 2.5])) };

  it("takes prices from one source and volumeChange from another", async () => {
    const c = new CompositePriceSource(prices, volume);
    expect(c.name).toBe("fake-prices");
    expect(c.volumeName).toBe("fake-volume");
    expect((await c.historical([], ETH)).get("x")!.usd).toBe(1);
    expect((await c.current([], ETH)).get("y")!.usd).toBe(2);
    expect((await c.firstRecorded!([], ETH)).get("z")).toBe(3);
    expect((await c.volumeChange!([{ asset: PEPE, timestamp: 5 }], ETH)).get(volumeKey(PEPE, 5))).toBe(2.5);
  });

  it("exposes no volumeChange without a volume source", () => {
    const c = new CompositePriceSource({ name: "p", historical: prices.historical, current: prices.current });
    expect(c.volumeChange).toBeUndefined();
    expect(c.firstRecorded).toBeUndefined();
  });

  it("feeds the early-entry report: volume data is available only with a volume source", async () => {
    const now = 1_765_000_000;
    const h = generateDemoHistory(DEMO_WALLETS[0]!.address, now);
    const base = new DemoPriceSource(() => now);
    const without = await buildProfile(h, new CompositePriceSource(base), { now });
    const withVol = await buildProfile(h, new CompositePriceSource(base, volume), { now });
    expect(without.early.volumeDataAvailable).toBe(false);
    expect(without.early.entries.every((e) => e.volumeChange7d === null)).toBe(true);
    expect(withVol.early.volumeDataAvailable).toBe(true);
    expect(withVol.early.entries.some((e) => e.volumeChange7d === 2.5)).toBe(true);
  });
});

/* ───────────────────────────── GoldRush */

const GR_BASE = "https://goldrush.test";
const grTx = (o: { n: number; at: string; from: string; to: string | null; value?: string; ok?: boolean; fee?: string; logs?: unknown[] }) => ({
  block_signed_at: o.at,
  block_height: 19_000_000 + o.n,
  block_hash: hash(1000 + o.n),
  tx_hash: hash(o.n),
  tx_offset: 7,
  successful: o.ok ?? true,
  miner_address: "0x95222290dd7278aa3ddd389cc1e1d165cc4bafe5",
  from_address: o.from,
  from_address_label: null,
  to_address: o.to,
  to_address_label: null,
  value: o.value ?? "0",
  value_quote: 0,
  pretty_value_quote: "$0.00",
  gas_offered: 250000,
  gas_spent: 150000,
  gas_price: 20000000000,
  fees_paid: o.fee ?? "3000000000000000",
  gas_quote: 7.12,
  log_events: o.logs ?? [],
});
const grLog = (o: { n: number; token: string; symbol: string; decimals: number; from: string; to: string; value: string; extraTopic?: string; decoded?: boolean }) => ({
  block_signed_at: "2024-03-02T10:00:00Z",
  block_height: 19_000_000 + o.n,
  tx_offset: 7,
  log_offset: o.n,
  tx_hash: hash(o.n),
  raw_log_topics: [TRANSFER, topic(o.from), topic(o.to), ...(o.extraTopic ? [o.extraTopic] : [])],
  sender_contract_decimals: o.decimals,
  sender_name: o.symbol + " Token",
  sender_contract_ticker_symbol: o.symbol,
  sender_address: o.token,
  sender_address_label: null,
  sender_logo_url: null,
  raw_log_data: o.extraTopic ? null : "0x" + BigInt(o.value).toString(16).padStart(64, "0"),
  decoded:
    o.decoded === false
      ? null
      : {
          name: "Transfer",
          signature: "Transfer(indexed address from, indexed address to, uint256 value)",
          params: [
            { name: "from", type: "address", indexed: true, decoded: true, value: o.from },
            { name: "to", type: "address", indexed: true, decoded: true, value: o.to },
            { name: "value", type: "uint256", indexed: false, decoded: true, value: o.value },
          ],
        },
});
const grPage = (items: unknown[], prev: string | null) => ({
  data: { address: W, updated_at: "2024-03-05T00:00:00Z", next_update_at: "2024-03-05T00:05:00Z", quote_currency: "USD", chain_id: 1, chain_name: "eth-mainnet", current_page: 0, links: { prev, next: null }, items },
  error: false,
  error_message: null,
  error_code: null,
});

const GR_PAGE_RECENT = grPage(
  [
    // swap: wallet pays USDC to the pool, receives PEPE; a pool->router WETH leg does not involve the wallet
    grTx({
      n: 3,
      at: "2024-03-02T10:00:00Z",
      from: W,
      to: ROUTER,
      logs: [
        grLog({ n: 31, token: USDC, symbol: "USDC", decimals: 6, from: W, to: POOL, value: "2500000000" }),
        grLog({ n: 32, token: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", symbol: "WETH", decimals: 18, from: POOL, to: ROUTER, value: "1000000000000000000" }),
        grLog({ n: 33, token: PEPE, symbol: "PEPE", decimals: 18, from: POOL, to: W, value: "123456789000000000000000000", decoded: false }),
      ],
    }),
    // an NFT (4-topic Transfer) received in someone else's transaction: not an ERC-20 transfer
    grTx({ n: 4, at: "2024-03-01T09:00:00Z", from: OTHER, to: NFT, logs: [grLog({ n: 41, token: NFT, symbol: "BAYC", decimals: 0, from: OTHER, to: W, value: "1", extraTopic: topic("0x0000000000000000000000000000000000000001") })] }),
    // a token airdrop in someone else's transaction: no wallet tx, one token transfer
    grTx({ n: 5, at: "2024-02-28T09:00:00Z", from: OTHER, to: USDC, logs: [grLog({ n: 51, token: USDC, symbol: "USDC", decimals: 6, from: OTHER, to: W, value: "1000000" })] }),
  ],
  `${GR_BASE}/v1/eth-mainnet/address/${W}/transactions_v3/page/1/`,
);
const GR_PAGE_OLDER = grPage(
  [
    grTx({ n: 2, at: "2024-02-10T08:00:00Z", from: W, to: ROUTER, ok: false, fee: "1000", logs: [grLog({ n: 21, token: USDC, symbol: "USDC", decimals: 6, from: W, to: POOL, value: "5" })] }),
    grTx({ n: 1, at: "2024-01-01T00:00:00Z", from: OTHER, to: W, value: "2000000000000000000" }),
  ],
  null,
);

describe("GoldRush history source", () => {
  const src = (extra = {}) => new GoldRushHistorySource("gr-key", { base: GR_BASE, http: { sleep: noSleep }, ...extra });
  const server = (fail?: (n: number) => Response | null) => {
    let n = 0;
    return stubFetch((u) => {
      const f = fail?.(++n);
      if (f) return f;
      return json(u.pathname.includes("/page/1/") ? GR_PAGE_OLDER : GR_PAGE_RECENT);
    });
  };

  it("normalises transactions and ERC-20 Transfer logs across pages", async () => {
    const calls = server();
    const h = await src().fetch(W, ETH);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.url.pathname).toBe(`/v1/eth-mainnet/address/${W}/transactions_v3/`);
    expect(calls[0]!.url.searchParams.get("no-logs")).toBe("false");
    expect(calls[0]!.headers.authorization).toBe("Bearer gr-key");

    expect(h.txs.map((t) => t.hash)).toEqual([hash(3), hash(2), hash(1)]);
    const swap = h.txs[0]!;
    expect(swap).toMatchObject({ from: W, to: ROUTER, value: "0", status: "success", fee: "3000000000000000", blockNumber: 19_000_003, timestamp: Date.parse("2024-03-02T10:00:00Z") / 1000 });
    expect(h.txs[1]!.status).toBe("failed");
    expect(h.txs[2]).toMatchObject({ from: OTHER, to: W, value: "2000000000000000000" });

    const tts = h.tokenTransfers.map((t) => [t.hash, t.token, t.from, t.to, t.value, t.decimals, t.symbol]);
    expect(tts).toEqual([
      [hash(3), USDC, W, POOL, "2500000000", 6, "USDC"],
      [hash(3), PEPE, POOL, W, "123456789000000000000000000", 18, "PEPE"], // value from raw log data when undecoded
      [hash(5), USDC, OTHER, W, "1000000", 6, "USDC"],
    ]);
    expect(h.internalTransfers).toEqual([]);
    expect(h.coverage).toMatchObject({ complete: true, providers: ["goldrush"], internalUnavailable: true, truncated: { txs: false, tokenTransfers: false, internal: false }, counts: { txs: 3, tokenTransfers: 3, internal: 0 } });
    expect(h.coverage.notes.join(" ")).toMatch(/internal/i);
  });

  it("flags truncation and trims to the fetched window", async () => {
    const calls = server();
    const h = await src().fetch(W, ETH, { maxPages: 1 });
    expect(calls).toHaveLength(1);
    expect(h.coverage.complete).toBe(false);
    expect(h.coverage.truncated.txs).toBe(true);
    expect(h.coverage.oldestTimestamp).toBe(Date.parse("2024-02-28T09:00:00Z") / 1000);
    expect(h.txs.map((t) => t.hash)).toEqual([hash(3)]);
    expect(h.coverage.notes.join(" ")).toMatch(/truncated at 1 pages/);
  });

  it("retries 429s and refuses links to another host", async () => {
    const calls = server((n) => (n === 1 ? json({ error: true, error_message: "Rate limit", error_code: 429 }, 429) : null));
    const h = await src().fetch(W, ETH);
    expect(calls).toHaveLength(3);
    expect(h.txs).toHaveLength(3);

    stubFetch(() => json(grPage([], "https://evil.test/v1/eth-mainnet/address/x/transactions_v3/page/1/")));
    await expect(src().fetch(W, ETH)).rejects.toThrow(/unexpected host/);
  });

  it("surfaces API errors in the body and unsupported networks", async () => {
    stubFetch(() => json({ data: null, error: true, error_message: "Insufficient credits", error_code: 402 }));
    await expect(src().fetch(W, ETH)).rejects.toThrow(/Insufficient credits/);
    expect(src().supports(UNSUPPORTED)).toBe(false);
    expect(src().supports({ ...ETH, chainId: 137 })).toBe(true);
  });

  it("builds a neighbor snapshot; the funder is known only when the page reaches the start of history", async () => {
    stubFetch(() => json(GR_PAGE_OLDER));
    const nb = await src().neighbor(W, ETH);
    expect(nb.funder).toEqual({ address: OTHER, hash: hash(1), timestamp: Date.parse("2024-01-01T00:00:00Z") / 1000 });
    // the failed transaction's logs are ignored, so the pool is not a counterparty
    expect(nb.counterparties.sort()).toEqual([OTHER, ROUTER].sort());

    stubFetch(() => json(GR_PAGE_RECENT));
    const nb2 = await src().neighbor(W, ETH);
    expect(nb2.funder).toBeNull();
    expect(nb2.tokenReceipts.map((r) => r.token).sort()).toEqual([PEPE, USDC].sort());

    stubFetch(() => json({}, 500));
    const nb3 = await src({ http: { sleep: noSleep, retries: 0 } }).neighbor(W, ETH);
    expect(nb3.error).toMatch(/500/);
  });
});

/* ───────────────────────────── Moralis */

const MO_BASE = "https://moralis.test/api/v2.2";
const moItem = (o: { n: number; at: string; from: string; to: string | null; value?: string; status?: string; fee?: string; erc20?: unknown[]; native?: unknown[]; internal?: unknown[] | null; category?: string }) => ({
  hash: hash(o.n),
  nonce: String(o.n),
  transaction_index: "12",
  from_address: o.from,
  from_address_label: null,
  to_address: o.to,
  to_address_label: null,
  value: o.value ?? "0",
  gas: "250000",
  gas_price: "20000000000",
  receipt_cumulative_gas_used: "1234567",
  receipt_gas_used: "150000",
  receipt_contract_address: null,
  receipt_status: o.status ?? "1",
  block_timestamp: o.at,
  block_number: String(19_000_000 + o.n),
  block_hash: hash(1000 + o.n),
  transaction_fee: o.fee ?? "0.003",
  method_label: o.category === "token swap" ? "swapExactTokensForETH" : null,
  nft_transfers: [],
  erc20_transfers: o.erc20 ?? [],
  native_transfers: o.native ?? [],
  ...(o.internal !== null ? { internal_transactions: o.internal ?? [] } : {}),
  summary: "Moralis summary that must not be used",
  possible_spam: false,
  category: o.category ?? "send",
});
const moErc20 = (o: { token: string; symbol: string; decimals: string; from: string; to: string; value: string; log: number; direction: string }) => ({
  token_name: o.symbol + " Token",
  token_symbol: o.symbol,
  token_logo: null,
  token_decimals: o.decimals,
  from_address: o.from,
  from_address_label: null,
  to_address: o.to,
  to_address_label: null,
  address: o.token,
  log_index: o.log,
  value: o.value,
  value_formatted: "0",
  possible_spam: false,
  verified_contract: true,
  security_score: 80,
  direction: o.direction,
});

const MO_PAGE_1 = {
  page: 0,
  page_size: 2,
  limit: "2",
  cursor: "cursor-page-2",
  result: [
    // swap token -> ETH: USDC out, ETH back through an internal transaction
    moItem({
      n: 3,
      at: "2024-03-02T10:00:00.000Z",
      from: W,
      to: ROUTER,
      category: "token swap",
      fee: "0.000420",
      erc20: [moErc20({ token: USDC, symbol: "USDC", decimals: "6", from: W, to: POOL, value: "2500000000", log: 31, direction: "send" })],
      native: [{ from_address: ROUTER, to_address: W, value: "1000000000000000000", value_formatted: "1", direction: "receive", internal_transaction: true, token_symbol: "ETH" }],
      internal: [
        { transaction_hash: hash(3), block_number: 19000003, type: "CALL", from: POOL, to: ROUTER, value: "1000000000000000000", gas: "1", gas_used: "1", input: "0x", output: "0x" },
        { transaction_hash: hash(3), block_number: 19000003, type: "CALL", from: ROUTER, to: W, value: "1000000000000000000", gas: "1", gas_used: "1", input: "0x", output: "0x" },
        { transaction_hash: hash(3), block_number: 19000003, type: "STATICCALL", from: ROUTER, to: W, value: "5", gas: "1", gas_used: "1", input: "0x", output: "0x" },
      ],
    }),
    // airdrop in someone else's transaction; internal_transactions absent -> fall back to native_transfers
    moItem({ n: 5, at: "2024-02-28T09:00:00.000Z", from: OTHER, to: PEPE, internal: null, erc20: [moErc20({ token: PEPE, symbol: "PEPE", decimals: "18", from: OTHER, to: W, value: "1000", log: 51, direction: "receive" })], native: [{ from_address: OTHER, to_address: W, value: "7", internal_transaction: true }] }),
  ],
};
const MO_PAGE_2 = {
  page: 1,
  page_size: 2,
  limit: "2",
  cursor: null,
  result: [
    moItem({ n: 2, at: "2024-02-10T08:00:00.000Z", from: W, to: ROUTER, status: "0", erc20: [moErc20({ token: USDC, symbol: "USDC", decimals: "6", from: W, to: POOL, value: "5", log: 21, direction: "send" })] }),
    moItem({ n: 1, at: "2024-01-01T00:00:00.000Z", from: OTHER, to: W, value: "2000000000000000000", category: "receive", native: [{ from_address: OTHER, to_address: W, value: "2000000000000000000", internal_transaction: false }] }),
  ],
};

describe("Moralis history source", () => {
  const src = (extra = {}) => new MoralisHistorySource("mo-key", { base: MO_BASE, http: { sleep: noSleep }, ...extra });
  const server = () => stubFetch((u) => json(u.searchParams.get("cursor") === "cursor-page-2" ? MO_PAGE_2 : u.searchParams.get("order") === "ASC" ? { ...MO_PAGE_2, result: [...MO_PAGE_2.result].reverse() } : MO_PAGE_1));

  it("follows the cursor and normalises native, ERC-20 and internal transfers", async () => {
    const calls = server();
    const h = await src().fetch(W, ETH);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.url.pathname).toBe(`/api/v2.2/wallets/${W}/history`);
    expect(calls[0]!.url.searchParams.get("chain")).toBe("eth");
    expect(calls[0]!.url.searchParams.get("include_internal_transactions")).toBe("true");
    expect(calls[1]!.url.searchParams.get("cursor")).toBe("cursor-page-2");
    expect(calls[0]!.headers["x-api-key"]).toBe("mo-key");

    expect(h.txs.map((t) => [t.hash, t.status])).toEqual([
      [hash(3), "success"],
      [hash(2), "failed"],
      [hash(1), "success"],
    ]);
    expect(h.txs[0]!.fee).toBe("420000000000000");
    expect(h.txs[0]!.method).toBe("swapExactTokensForETH");
    expect(h.txs[2]!.value).toBe("2000000000000000000");
    expect(h.tokenTransfers.map((t) => [t.hash, t.token, t.from, t.to, t.value, t.decimals, t.logIndex])).toEqual([
      [hash(3), USDC, W, POOL, "2500000000", 6, 31],
      [hash(5), PEPE, OTHER, W, "1000", 18, 51],
    ]);
    // only CALL internal transactions touching the wallet; fallback to native_transfers when absent
    expect(h.internalTransfers.map((t) => [t.hash, t.from, t.to, t.value])).toEqual([
      [hash(3), ROUTER, W, "1000000000000000000"],
      [hash(5), OTHER, W, "7"],
    ]);
    expect(h.coverage).toMatchObject({ complete: true, providers: ["moralis"], internalUnavailable: false, counts: { txs: 3, tokenTransfers: 2, internal: 2 } });
    expect(h.coverage.notes.join(" ")).toMatch(/not used/);
  });

  it("flags truncation when the cursor remains at the page limit", async () => {
    server();
    const h = await src().fetch(W, ETH, { maxPages: 1 });
    expect(h.coverage.complete).toBe(false);
    expect(h.coverage.truncated).toEqual({ txs: true, tokenTransfers: true, internal: true });
    expect(h.coverage.oldestTimestamp).toBe(Date.parse("2024-02-28T09:00:00Z") / 1000);
    expect(h.txs).toHaveLength(1);
  });

  it("reports an empty wallet as complete and empty, and retries 429s", async () => {
    let n = 0;
    stubFetch(() => (++n === 1 ? json({ message: "Too many requests" }, 429) : json({ page: 0, page_size: 100, cursor: null, result: [] })));
    const h = await src().fetch(W, ETH);
    expect(n).toBe(2);
    expect(h.txs).toEqual([]);
    expect(h.coverage.complete).toBe(true);
    expect(h.coverage.internalUnavailable).toBe(false);
  });

  it("rejects a bad key with a configuration error", async () => {
    stubFetch(() => json({ message: "Invalid key" }, 401));
    await expect(src().fetch(W, ETH)).rejects.toMatchObject({ code: "PROVIDER_NOT_CONFIGURED" });
  });

  it("finds the funder from the oldest transactions in neighbor()", async () => {
    server();
    const nb = await src().neighbor(W, ETH);
    expect(nb.funder).toEqual({ address: OTHER, hash: hash(1), timestamp: Date.parse("2024-01-01T00:00:00Z") / 1000 });
    expect(nb.tokenReceipts.map((r) => r.token)).toEqual([PEPE]);
    expect(nb.counterparties).toContain(ROUTER);
    expect(nb.counterparties).not.toContain(W);
  });
});

/* ───────────────────────────── provider selection */

describe("history provider selection", () => {
  const robinhood = toNetworkContext(getChain("robinhood")!);
  const pick = (env: Record<string, string>, n: NetworkContext = ETH) => historySourceFor(n, dnaConfig(env), env).name;

  it("auto mode prefers alchemy, goldrush, moralis, then explorer", () => {
    expect(pick({})).toBe("explorer");
    expect(pick({ MORALIS_API_KEY: "m" })).toBe("moralis");
    expect(pick({ MORALIS_API_KEY: "m", GOLDRUSH_API_KEY: "g" })).toBe("goldrush");
    expect(pick({ MORALIS_API_KEY: "m", GOLDRUSH_API_KEY: "g", ALCHEMY_API_KEY: "a" })).toBe("alchemy");
    // networks the keyed providers do not cover fall through to explorers
    expect(pick({ MORALIS_API_KEY: "m", GOLDRUSH_API_KEY: "g" }, robinhood)).toBe("explorer");
  });

  it("a pinned provider fails loudly when unconfigured or unsupported", () => {
    expect(pick({ DNA_HISTORY_PROVIDER: "goldrush", GOLDRUSH_API_KEY: "g", ALCHEMY_API_KEY: "a" })).toBe("goldrush");
    expect(pick({ DNA_HISTORY_PROVIDER: "moralis", MORALIS_API_KEY: "m" })).toBe("moralis");
    expect(() => pick({ DNA_HISTORY_PROVIDER: "goldrush" })).toThrow(/GOLDRUSH_API_KEY/);
    expect(() => pick({ DNA_HISTORY_PROVIDER: "moralis", MORALIS_API_KEY: "m" }, robinhood)).toThrow(/does not support/);
    expect(() => dnaConfig({ DNA_HISTORY_PROVIDER: "covalent" })).toThrow();
  });

  it("listNetworks reports providers in preference order", () => {
    const env = { GOLDRUSH_API_KEY: "g", MORALIS_API_KEY: "m", DNA_DEMO_ENABLED: "false" };
    const nets = listNetworks(env);
    const eth = nets.find((n) => n.slug === "ethereum")!;
    expect(eth.historyProviders.slice(0, 2)).toEqual(["goldrush", "moralis"]);
    expect(eth.notes.join(" ")).toMatch(/GoldRush history has no internal transfers/);
    const rh = nets.find((n) => n.slug === "robinhood");
    if (rh) expect(rh.historyProviders).not.toContain("goldrush");
    const pinned = listNetworks({ ...env, DNA_HISTORY_PROVIDER: "moralis" }).find((n) => n.slug === "ethereum")!;
    expect(pinned.historyProviders).toEqual(["moralis"]);
    const noVolume = listNetworks({ DNA_VOLUME_PROVIDER: "none", DNA_DEMO_ENABLED: "false" }).find((n) => n.slug === "ethereum")!;
    expect(noVolume.notes.join(" ")).toMatch(/volume change is unavailable/);
  });

  it("volume provider config defaults to geckoterminal", () => {
    expect(dnaConfig({}).DNA_VOLUME_PROVIDER).toBe("geckoterminal");
    expect(dnaConfig({ DNA_VOLUME_PROVIDER: "none" }).DNA_VOLUME_PROVIDER).toBe("none");
    expect(() => dnaConfig({ DNA_VOLUME_PROVIDER: "dexscreener" })).toThrow();
  });
});
