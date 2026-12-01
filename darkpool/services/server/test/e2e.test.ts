/**
 * End-to-end: anvil + real contracts (forge script) + Postgres + API/matcher/relayer/indexer.
 * Two wallets submit encrypted orders → private matching → on-chain settlement → encrypted status updates.
 *
 * Requires: anvil + forge on PATH (or ~/.foundry/bin), Postgres at TEST_DATABASE_URL.
 */
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPublicClient, createWalletClient, http, parseEther, type Address, type Hex, type PublicClient } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { localDev, parseDeployment, registryAbi, settlementAbi, vaultAbi, type Deployment } from "@darkpool/chain";
import { deriveKeyPair, deriveWalletKeys, fromHex, keyDerivationMessage, randomBytes, toHex } from "@darkpool/crypto";
import {
  cancelTypedData, limitAmounts, openStatus, orderDigest, orderHash, orderTypedData, sealCancel, sealOrder, ZERO_ADDRESS,
  type Order, type OrderStatus, type SealedStatus,
} from "@darkpool/sdk";
import { connect, migrate, type Db } from "../src/db";
import { createApi } from "../src/api";
import { Matcher } from "../src/matcher";
import { Relayer } from "../src/relayer";
import { Indexer } from "../src/indexer";
import type { BaseConfig } from "../src/config";

const FOUNDRY = `${homedir()}/.foundry/bin`;
const PORT = 8600 + Math.floor(Math.random() * 300);
const RPC = `http://127.0.0.1:${PORT}`;
const CONTRACTS = new URL("../../../contracts/", import.meta.url).pathname;
const DB_URL = process.env.TEST_DATABASE_URL ?? "postgres://darkpool:darkpool@127.0.0.1:5432/darkpool_test";

// Anvil default dev keys (public, test-only).
const K = [
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
  "0x47e179ec197488593b187f80a00eeb0da91f1b9d0b13f8733639f19c30a34926",
] as const;

let anvil: ChildProcess;
let db: Db;
let client: PublicClient;
let dep: Deployment;
let cfg: BaseConfig;
let api: ReturnType<typeof createApi>;
let matcher: Matcher;
let relayer: Relayer;
let indexer: Indexer;
let matcherEncKey: Uint8Array;
const deployer = privateKeyToAccount(K[0]);
const alice = privateKeyToAccount(K[1]);
const bob = privateKeyToAccount(K[2]);
const carol = privateKeyToAccount(K[3]);

const wallet = (a: PrivateKeyAccount) => createWalletClient({ chain: localDev, transport: http(RPC), account: a });
const E18 = 10n ** 18n;
const E6 = 10n ** 6n;

async function waitRpc() {
  for (let i = 0; i < 100; i++) {
    try { await client.getBlockNumber(); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error("anvil did not start");
}

async function fund(a: PrivateKeyAccount, hype: bigint, usdc: bigint) {
  const w = wallet(a);
  const erc20 = [
    { type: "function", name: "mint", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [], stateMutability: "nonpayable" },
    { type: "function", name: "approve", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [{ type: "bool" }], stateMutability: "nonpayable" },
  ] as const;
  const txs = [
    await w.writeContract({ address: dep.usdc, abi: erc20, functionName: "mint", args: [a.address, usdc] }),
    await w.writeContract({ address: dep.usdc, abi: erc20, functionName: "approve", args: [dep.vault, usdc] }),
    await w.writeContract({ address: dep.vault, abi: vaultAbi, functionName: "deposit", args: [dep.usdc, usdc] }),
    await w.writeContract({ address: dep.vault, abi: vaultAbi, functionName: "depositNative", value: hype }),
  ];
  for (const h of txs) expect((await client.waitForTransactionReceipt({ hash: h })).status).toBe("success");
}

async function keysFor(a: PrivateKeyAccount) {
  const sig = await a.signMessage({ message: keyDerivationMessage(dep.chainId, dep.settlement, a.address) });
  return deriveWalletKeys(fromHex(sig));
}

async function submit(a: PrivateKeyAccount, side: "buy" | "sell", size: string, price: string, extra: Partial<Order> = {}) {
  const keys = await keysFor(a);
  const epoch = (await client.readContract({ address: dep.settlement, abi: settlementAbi, functionName: "makerEpoch", args: [a.address] })) as bigint;
  const amt = limitAmounts({ side, size, limitPrice: price, baseDecimals: 18, quoteDecimals: 6 });
  const order: Order = {
    maker: a.address,
    sellToken: side === "sell" ? dep.whype : dep.usdc,
    buyToken: side === "sell" ? dep.usdc : dep.whype,
    ...amt, minFillSell: 0n, maxFillPerBatch: 0n, minFillInterval: 0, validAfter: 0n,
    expiry: BigInt(Math.floor(Date.now() / 1000) + 3600), epoch, counterparty: ZERO_ADDRESS,
    salt: toHex(randomBytes(32)), ...extra,
  };
  const signature = await a.signTypedData(orderTypedData(order, dep.chainId, dep.settlement));
  const env = await sealOrder({ matcherKey: matcherEncKey, chainId: dep.chainId, settlement: dep.settlement, order, signature, viewKey: keys.view.publicKey });
  const res = await api.request("/v1/orders", { method: "POST", body: JSON.stringify(env), headers: { "content-type": "application/json" } });
  expect(res.status).toBe(202);
  return { order, env, keys, hash: orderHash(order) };
}

async function latestStatus(handle: string, keys: Awaited<ReturnType<typeof keysFor>>): Promise<OrderStatus | null> {
  const res = await api.request("/v1/status", { method: "POST", body: JSON.stringify({ handles: [handle] }), headers: { "content-type": "application/json" } });
  const { statuses } = (await res.json()) as { statuses: SealedStatus[] };
  if (!statuses.length) return null;
  return openStatus(keys.view, statuses[statuses.length - 1]!, dep.chainId, dep.settlement);
}

const vbal = (u: Address, t: Address) => client.readContract({ address: dep.vault, abi: vaultAbi, functionName: "balanceOf", args: [u, t] }) as Promise<bigint>;

beforeAll(async () => {
  anvil = spawn(`${FOUNDRY}/anvil`, ["--port", String(PORT), "--silent", "--chain-id", "31337"], { stdio: "ignore" });
  client = createPublicClient({ chain: localDev, transport: http(RPC) }) as PublicClient;
  await waitRpc();

  const seed = randomBytes(32);
  const hpke = await deriveKeyPair(seed);
  const matcherSigner = privateKeyToAccount(K[4]);
  execFileSync(`${FOUNDRY}/forge`, ["script", "script/Deploy.s.sol", "--rpc-url", RPC, "--broadcast", "--private-key", K[0], "--slow"], {
    cwd: CONTRACTS,
    env: { ...process.env, MATCHER_SIGNER: matcherSigner.address, MATCHER_ENC_KEY: toHex(hpke.publicKey) },
    stdio: "pipe",
  });
  dep = parseDeployment(JSON.parse(readFileSync(`${CONTRACTS}deployments/31337.json`, "utf8")));
  cfg = { databaseUrl: DB_URL, rpcUrl: RPC, chain: localDev, deployment: dep };

  db = connect(DB_URL);
  await db.query("DROP TABLE IF EXISTS envelopes, statuses, matcher_state, matcher_cursor, batches, history_blobs, otc_messages, otc_rooms, chain_batches, chain_fills, chain_otc, chain_vault, indexer_checkpoint CASCADE");
  await migrate(db);

  api = createApi({ db, client, cfg, batchMs: 1000, ipOf: () => "test" });
  matcher = new Matcher(db, client, cfg, {
    seed, hpke, signer: matcherSigner, batchMs: 1000, maxOrderLifetimeSec: 86400, maxOpenPerMaker: 20,
    minBase: 10n ** 16n, minQuote: 500_000n,
  });
  relayer = new Relayer(db, client, cfg, deployer);
  indexer = new Indexer(db, client, cfg);

  // Clients read the matcher key from the on-chain registry, never from the API.
  const reg = (await client.readContract({ address: dep.registry, abi: registryAbi, functionName: "current" })) as { encryptionKey: Hex };
  matcherEncKey = fromHex(reg.encryptionKey);
  expect(await matcher.checkRegistry()).toMatchObject({ ok: true, mode: "OperatorTrusted" });

  await fund(alice, 100n * E18, 1n * E6);
  await fund(bob, 1n * E18, 10_000n * E6);
  await fund(carol, 1n * E18, 10_000n * E6);
}, 300_000);

afterAll(async () => {
  anvil?.kill();
  await db?.end();
});

async function cycle() {
  await matcher.tick(); // ingest + auction → signed batch
  await relayer.tick(); // submit
  await matcher.tick(); // observe confirmation + emit statuses
}

describe("DARKPOOL end-to-end", () => {
  it("TS EIP-712 digest equals the contract's orderDigest", async () => {
    const o: Order = {
      maker: alice.address, sellToken: dep.whype, buyToken: dep.usdc, sellAmount: E18, minBuyAmount: 40n * E6, maxBuyAmount: 0n, minFillSell: 0n,
      maxFillPerBatch: 0n, minFillInterval: 0, validAfter: 0n, expiry: 2_000_000_000n, epoch: 0n, counterparty: ZERO_ADDRESS, salt: toHex(randomBytes(32)),
    };
    const onchain = await client.readContract({ address: dep.settlement, abi: settlementAbi, functionName: "orderDigest", args: [o] as never });
    expect(onchain).toBe(orderDigest(o, dep.chainId, dep.settlement));
  });

  it("matches two private orders and settles them on-chain", async () => {
    const aH0 = await vbal(alice.address, dep.whype);
    const aU0 = await vbal(alice.address, dep.usdc);
    const bH0 = await vbal(bob.address, dep.whype);

    const ask = await submit(alice, "sell", "10", "39");
    const bid = await submit(bob, "buy", "10", "41");

    // Before matching, the operator DB holds no plaintext: neither maker address appears anywhere.
    const dump = JSON.stringify((await db.query("SELECT * FROM envelopes")).rows).toLowerCase();
    expect(dump).not.toContain(alice.address.slice(2).toLowerCase());
    expect(dump).not.toContain(bob.address.slice(2).toLowerCase());

    await cycle();

    // Uniform midpoint price 40 → alice sells 10 WHYPE for 400 USDC.
    expect(await vbal(alice.address, dep.whype)).toBe(aH0 - 10n * E18);
    expect(await vbal(alice.address, dep.usdc)).toBe(aU0 + 400n * E6);
    expect(await vbal(bob.address, dep.whype)).toBe(bH0 + 10n * E18);

    if (process.env.DEBUG_E2E) {
      const r = await api.request("/v1/status", { method: "POST", body: JSON.stringify({ handles: [ask.env.handle] }), headers: { "content-type": "application/json" } });
      const { statuses } = (await r.json()) as { statuses: SealedStatus[] };
      for (const st of statuses) console.log("STATUS", st.seq, JSON.stringify(await openStatus(ask.keys.view, st, dep.chainId, dep.settlement)));
      console.log("BATCHES", JSON.stringify((await db.query("SELECT batch_id, status, error_name, error FROM batches")).rows));
    }
    const sa = await latestStatus(ask.env.handle, ask.keys);
    const sb = await latestStatus(bid.env.handle, bid.keys);
    expect(sa).toMatchObject({ state: "filled", sold: (10n * E18).toString(), received: (400n * E6).toString() });
    expect(sb?.state).toBe("filled");
    expect(sa?.lastTxHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(sa?.receipt?.signature).toMatch(/^0x/);

    // A third party (bob's keys) cannot read alice's status.
    const res = await api.request("/v1/status", { method: "POST", body: JSON.stringify({ handles: [ask.env.handle] }), headers: { "content-type": "application/json" } });
    const { statuses } = (await res.json()) as { statuses: SealedStatus[] };
    await expect(openStatus(bid.keys.view, statuses[0]!, dep.chainId, dep.settlement)).rejects.toThrow();
  });

  it("partially fills a large order across two counterparties at one price", async () => {
    const ask = await submit(alice, "sell", "20", "38");
    const b1 = await submit(bob, "buy", "5", "40");
    const b2 = await submit(carol, "buy", "5", "40");
    await cycle();
    const s = await latestStatus(ask.env.handle, ask.keys);
    expect(s?.state).toBe("partially_filled");
    expect(s?.sold).toBe((10n * E18).toString());
    expect((await latestStatus(b1.env.handle, b1.keys))?.state).toBe("filled");
    expect((await latestStatus(b2.env.handle, b2.keys))?.state).toBe("filled");
    // Leave the remainder open for the next test, then cancel on-chain.
    const tx = await wallet(alice).writeContract({ address: dep.settlement, abi: settlementAbi, functionName: "cancel", args: [[ask.hash]] });
    await client.waitForTransactionReceipt({ hash: tx });
    await matcher.tick();
    expect((await latestStatus(ask.env.handle, ask.keys))?.state).toBe("cancelled");
  });

  it("a non-crossing order never reaches the chain or the batch table", async () => {
    const ask = await submit(alice, "sell", "1", "60");
    const bid = await submit(bob, "buy", "1", "30");
    await cycle();
    expect((await latestStatus(ask.env.handle, ask.keys))?.state).toBe("open");
    expect((await latestStatus(bid.env.handle, bid.keys))?.state).toBe("open");
    const batches = JSON.stringify((await db.query("SELECT payload FROM batches")).rows).toLowerCase();
    expect(batches).not.toContain(ask.hash.slice(2).toLowerCase());
    expect(batches).not.toContain(ask.order.salt.slice(2).toLowerCase());

    // Off-chain cancel envelope (indistinguishable from an order at the API).
    const sig = await alice.signTypedData(cancelTypedData(ask.hash, dep.chainId, dep.settlement));
    const env = await sealCancel({ matcherKey: matcherEncKey, chainId: dep.chainId, settlement: dep.settlement, maker: alice.address, orderHash: ask.hash, signature: sig });
    expect(env.ct.length).toBe(ask.env.ct.length);
    await api.request("/v1/orders", { method: "POST", body: JSON.stringify(env), headers: { "content-type": "application/json" } });
    await matcher.tick();
    expect((await latestStatus(ask.env.handle, ask.keys))?.state).toBe("cancelled");
  });

  it("rejects forged signatures, wrong-deployment envelopes and replays", async () => {
    // Bob signs an order claiming alice as maker.
    const keys = await keysFor(bob);
    const epoch = 0n;
    const forged: Order = {
      maker: alice.address, sellToken: dep.whype, buyToken: dep.usdc, sellAmount: E18, minBuyAmount: 1n, maxBuyAmount: 0n, minFillSell: 0n, maxFillPerBatch: 0n,
      minFillInterval: 0, validAfter: 0n, expiry: BigInt(Math.floor(Date.now() / 1000) + 600), epoch, counterparty: ZERO_ADDRESS, salt: toHex(randomBytes(32)),
    };
    const signature = await bob.signTypedData(orderTypedData(forged, dep.chainId, dep.settlement));
    const env = await sealOrder({ matcherKey: matcherEncKey, chainId: dep.chainId, settlement: dep.settlement, order: forged, signature, viewKey: keys.view.publicKey });
    await api.request("/v1/orders", { method: "POST", body: JSON.stringify(env), headers: { "content-type": "application/json" } });
    await matcher.tick();
    expect(await latestStatus(env.handle, keys)).toMatchObject({ state: "rejected", reason: "invalid signature" });

    // Same handle again → 409.
    const again = await api.request("/v1/orders", { method: "POST", body: JSON.stringify(env), headers: { "content-type": "application/json" } });
    expect(again.status).toBe(409);

    // Malformed / wrong-size envelopes never reach storage.
    const bad = await api.request("/v1/orders", { method: "POST", body: JSON.stringify({ ...env, handle: "ff".repeat(16), ct: env.ct.slice(4) }), headers: { "content-type": "application/json" } });
    expect(bad.status).toBe(400);

    // Envelope sealed for another chain id is dropped silently (no status can be produced).
    const other = await sealOrder({ matcherKey: matcherEncKey, chainId: 99901, settlement: dep.settlement, order: forged, signature, viewKey: keys.view.publicKey });
    await api.request("/v1/orders", { method: "POST", body: JSON.stringify(other), headers: { "content-type": "application/json" } });
    await matcher.tick();
    expect(await latestStatus(other.handle, keys)).toBeNull();
  });

  it("indexes public settlement data for stats and trade prints", async () => {
    for (let i = 0; i < 5; i++) await indexer.tick();
    const stats = (await (await api.request("/v1/stats")).json()) as { totals: { batches: number; fills: number } };
    expect(stats.totals.batches).toBe(2);
    expect(stats.totals.fills).toBe(5);
    const trades = (await (await api.request("/v1/trades")).json()) as { trades: { price_x18: string }[] };
    expect(trades.trades.map((t) => t.price_x18).sort()).toEqual(["39000000", "40000000"]);
  });

  it("withdrawals work and are independent of the matcher", async () => {
    const before = await client.getBalance({ address: alice.address });
    const tx = await wallet(alice).writeContract({ address: dep.vault, abi: vaultAbi, functionName: "withdrawNative", args: [parseEther("1"), alice.address] });
    const r = await client.waitForTransactionReceipt({ hash: tx });
    expect(r.status).toBe("success");
    expect(await client.getBalance({ address: alice.address })).toBeGreaterThan(before);
  });
});
