import { expect, test, type APIRequestContext } from "@playwright/test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";

const BASE = "http://localhost:3000";

async function siwe(request: APIRequestContext, pk = generatePrivateKey(), tweak: Partial<Parameters<typeof createSiweMessage>[0]> = {}) {
  const account = privateKeyToAccount(pk);
  const { data } = await (await request.post("/api/auth/nonce")).json();
  const message = createSiweMessage({ domain: "localhost:3000", address: account.address, uri: BASE, version: "1", chainId: 4663, nonce: data.nonce, issuedAt: new Date(), statement: "Sign in to RADAR.", ...tweak });
  const signature = await account.signMessage({ message });
  return { account, message, signature, pk };
}

test.describe("API: validation and errors", () => {
  test("networks endpoint returns the registry with Robinhood Chain", async ({ request }) => {
    const r = await request.get("/api/networks");
    expect(r.status()).toBe(200);
    const { data } = await r.json();
    const rh = data.find((c: { id: number }) => c.id === 4663);
    expect(rh).toMatchObject({ slug: "robinhood", nativeCurrency: { symbol: "ETH" }, testnet: false });
    expect(data.find((c: { id: number }) => c.id === 46630).testnet).toBe(true);
    for (const id of [56, 1, 8453, 42161, 10, 137, 43114]) expect(data.some((c: { id: number }) => c.id === id)).toBe(true);
  });
  test("invalid address → 400 INVALID_INPUT", async ({ request }) => {
    const r = await request.get("/api/tokens/bsc/0x123");
    expect(r.status()).toBe(400);
    expect((await r.json()).error.code).toBe("INVALID_INPUT");
  });
  test("bad checksum → 400", async ({ request }) => {
    const r = await request.get("/api/wallets/ethereum/0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756cc2");
    expect(r.status()).toBe(400);
  });
  test("unsupported chain → 400", async ({ request }) => {
    const r = await request.get("/api/tokens/solana/0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2");
    expect(r.status()).toBe(400);
    expect((await r.json()).error.message).toContain("Unsupported chain");
  });
  test("replay validates window and block parameters", async ({ request }) => {
    const base = "/api/replay/ethereum/0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2";
    for (const q of ["?window=5", "?anchor=middle", "?from=-1", "?to=abc"]) {
      const r = await request.get(base + q);
      expect(r.status(), q).toBe(400);
      expect((await r.json()).error.code).toBe("INVALID_INPUT");
    }
    expect((await request.get("/api/replay/ethereum/0x123")).status()).toBe(400);
  });
  test("protected routes require auth", async ({ request }) => {
    expect((await request.get("/api/watchlists")).status()).toBe(401);
    expect((await request.post("/api/alerts", { data: {} })).status()).toBe(401);
  });
  test("malformed JSON body → 400", async ({ request }) => {
    const r = await request.post("/api/auth/verify", { headers: { "content-type": "application/json" }, data: "{nope" });
    expect(r.status()).toBe(400);
  });
  test("provider failures surface as typed errors, never fabricated data", async ({ request }) => {
    const r = await request.get("/api/tokens/ethereum/0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2");
    const body = await r.json();
    if (r.status() === 200) {
      // live RPC reachable: data must be real WETH metadata
      expect(body.data.metadata.symbol).toBe("WETH");
      expect(body.data.metadata.decimals).toBe(18);
      expect(body.data.marketCapUsd.available).toBe(false);
    } else {
      expect([502, 503, 504]).toContain(r.status());
      expect(body.ok).toBe(false);
      expect(body.data).toBeUndefined();
    }
  });
});

test.describe("API: Sign-In with Ethereum", () => {
  test("full flow: nonce → verify → session → logout", async ({ request }) => {
    const s = await siwe(request);
    const v = await request.post("/api/auth/verify", { data: { message: s.message, signature: s.signature } });
    expect(v.status()).toBe(200);
    expect((await v.json()).data.address).toBe(s.account.address);
    const sess = await (await request.get("/api/auth/session")).json();
    expect(sess.data.address).toBe(s.account.address.toLowerCase());
    await request.post("/api/auth/logout");
    expect((await (await request.get("/api/auth/session")).json()).data).toBeNull();
  });
  test("replayed message/nonce is rejected", async ({ request }) => {
    const s = await siwe(request);
    expect((await request.post("/api/auth/verify", { data: { message: s.message, signature: s.signature } })).status()).toBe(200);
    const replay = await request.post("/api/auth/verify", { data: { message: s.message, signature: s.signature } });
    expect(replay.status()).toBe(401);
    expect((await replay.json()).error.message).toMatch(/nonce/i);
  });
  test("signature from a different key is rejected", async ({ request }) => {
    const s = await siwe(request);
    const other = privateKeyToAccount(generatePrivateKey());
    const r = await request.post("/api/auth/verify", { data: { message: s.message, signature: await other.signMessage({ message: s.message }) } });
    expect(r.status()).toBe(401);
  });
  test("wrong domain is rejected", async ({ request }) => {
    const s = await siwe(request, undefined, { domain: "evil.example" });
    const r = await request.post("/api/auth/verify", { data: { message: s.message, signature: s.signature } });
    expect(r.status()).toBe(401);
    expect((await r.json()).error.message).toMatch(/domain/i);
  });
  test("unknown nonce is rejected", async ({ request }) => {
    const account = privateKeyToAccount(generatePrivateKey());
    const message = createSiweMessage({ domain: "localhost:3000", address: account.address, uri: BASE, version: "1", chainId: 1, nonce: "deadbeefdeadbeef", issuedAt: new Date() });
    const r = await request.post("/api/auth/verify", { data: { message, signature: await account.signMessage({ message }) } });
    expect(r.status()).toBe(401);
  });
  test("expired message is rejected", async ({ request }) => {
    const s = await siwe(request, undefined, { expirationTime: new Date(Date.now() - 1000), issuedAt: new Date(Date.now() - 60_000) });
    expect((await request.post("/api/auth/verify", { data: { message: s.message, signature: s.signature } })).status()).toBe(401);
  });
});

test.describe("API: watchlists and alerts persistence", () => {
  test("watchlist items persist across logout and re-authentication", async ({ playwright }) => {
    const pk = generatePrivateKey();
    const a = await playwright.request.newContext({ baseURL: BASE });
    const s1 = await siwe(a, pk);
    await a.post("/api/auth/verify", { data: { message: s1.message, signature: s1.signature } });
    const lists = (await (await a.get("/api/watchlists")).json()).data;
    expect(lists[0].name).toBe("Default");
    const add = await a.post(`/api/watchlists/${lists[0].id}/items`, { data: { kind: "WALLET", chain: "ethereum", address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", label: "vitalik.eth" } });
    expect(add.status()).toBe(200);
    // idempotent
    await a.post(`/api/watchlists/${lists[0].id}/items`, { data: { kind: "WALLET", chain: "ethereum", address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045" } });
    await a.post("/api/auth/logout");
    expect((await a.get("/api/watchlists")).status()).toBe(401);
    await a.dispose();

    const b = await playwright.request.newContext({ baseURL: BASE });
    const s2 = await siwe(b, pk);
    await b.post("/api/auth/verify", { data: { message: s2.message, signature: s2.signature } });
    const again = (await (await b.get("/api/watchlists")).json()).data;
    expect(again[0].items).toHaveLength(1);
    expect(again[0].items[0]).toMatchObject({ kind: "WALLET", chainId: 1, address: "0xd8da6bf26964af9d7eed9e03e53415d37aa96045", label: "vitalik.eth" });
    // another user cannot touch it
    const c = await playwright.request.newContext({ baseURL: BASE });
    const s3 = await siwe(c);
    await c.post("/api/auth/verify", { data: { message: s3.message, signature: s3.signature } });
    expect((await c.delete(`/api/watchlists/items/${again[0].items[0].id}`)).status()).toBe(404);
    expect((await b.delete(`/api/watchlists/items/${again[0].items[0].id}`)).status()).toBe(200);
    await b.dispose();
    await c.dispose();
  });

  test("alert rules: validation, create, edit, toggle, delete", async ({ request }) => {
    const s = await siwe(request);
    await request.post("/api/auth/verify", { data: { message: s.message, signature: s.signature } });
    const bad = await request.post("/api/alerts", { data: { name: "x", type: "LARGE_SWAP", chain: "bsc", target: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", params: {} } });
    expect(bad.status()).toBe(400);
    expect((await bad.json()).error.message).toContain("params.minUsd");
    const ok = await request.post("/api/alerts", { data: { name: "WBNB swaps", type: "LARGE_SWAP", chain: "bsc", target: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", params: { minUsd: 100000 } } });
    expect(ok.status()).toBe(200);
    const rule = (await ok.json()).data;
    expect(rule).toMatchObject({ chainId: 56, target: "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c", params: { minUsd: 100000 }, enabled: true });
    const edit = await request.patch(`/api/alerts/${rule.id}`, { data: { params: { minUsd: 250000 }, enabled: false } });
    expect((await edit.json()).data).toMatchObject({ enabled: false, params: { minUsd: 250000 } });
    const list = (await (await request.get("/api/alerts")).json()).data;
    expect(list.map((r: { id: string }) => r.id)).toContain(rule.id);
    expect((await request.get("/api/alerts/history")).status()).toBe(200);
    expect((await request.delete(`/api/alerts/${rule.id}`)).status()).toBe(200);
    expect((await request.delete(`/api/alerts/${rule.id}`)).status()).toBe(404);
  });

  test("preferences persist and webhook must be https", async ({ request }) => {
    const s = await siwe(request);
    await request.post("/api/auth/verify", { data: { message: s.message, signature: s.signature } });
    expect((await request.patch("/api/me", { data: { webhookUrl: "http://insecure.example" } })).status()).toBe(400);
    expect((await request.patch("/api/me", { data: { defaultChain: "base", theme: "light" } })).status()).toBe(200);
    expect((await (await request.get("/api/me")).json()).data.preferences).toMatchObject({ defaultChain: "base", theme: "light" });
  });
});
