import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { custom, parseEther, type Address, type PublicClient } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { computeStealthPrivateKey, encodeReceipt, decodeReceipt, erc20Abi, keysFromPrivateKeys, metaAddressOf, randomPrivateKey, type StealthKeys } from "@shade/stealth";
import { funded, localChain, startEvm, type LocalEvm } from "@shade/stealth/testing";
import { buildPaymentPlan, type PaymentPlan } from "@/lib/send/plan";
import { executePlan } from "@/lib/send/execute";
import { fetchAnnouncements, paymentFromReceipt, scanForPayments } from "@/lib/scan/scanner";
import { loadHoldings } from "@/lib/scan/balances";
import { quoteNativeSweep, sweepStealthAddress, SweepError } from "@/lib/sweep/sweep";

let evm: LocalEvm;
let announcer: Address;
let token: Address;
let alice: StealthKeys;
let bob: StealthKeys;
const viewing = (k: StealthKeys) => ({ viewingPrivateKey: k.viewingPrivateKey, spendingPublicKey: k.spendingPublicKey });

async function pay(keys: StealthKeys, opts: { amount: bigint; token?: Address; stipend?: bigint; announce?: boolean }): Promise<PaymentPlan> {
  const plan = buildPaymentPlan({
    chainId: localChain.id,
    meta: metaAddressOf(keys),
    asset: opts.token ? { kind: "erc20", token: opts.token } : { kind: "native" },
    amount: opts.amount,
    stipend: opts.stipend,
    announcer,
  });
  const p = opts.announce === false ? { ...plan, calls: plan.calls.filter((c) => c.kind !== "announce") } : plan;
  await executePlan({ wallet: evm.wallet, client: evm.client, account: funded, chain: localChain, plan: p });
  return plan;
}

beforeAll(async () => {
  evm = await startEvm();
  ({ announcer } = await evm.deployCanonical());
  token = await evm.deployToken();
  alice = keysFromPrivateKeys(randomPrivateKey(), randomPrivateKey());
  bob = keysFromPrivateKeys(randomPrivateKey(), randomPrivateKey());
});
afterAll(async () => evm?.close());

describe("scanner", () => {
  it("finds only its own payments, across tiny chunks, and resumes incrementally", async () => {
    const p1 = await pay(alice, { amount: parseEther("2") });
    await pay(bob, { amount: parseEther("3") });
    const p2 = await pay(alice, { amount: 5_000_000n, token, stipend: parseEther("0.01") });

    const progress: bigint[] = [];
    const s1 = await scanForPayments({ client: evm.client, announcer, startBlock: 0n, keys: viewing(alice), chainId: localChain.id, initialChunk: 2n, onProgress: (p) => progress.push(p.scannedTo) });
    expect(new Set(s1.payments.map((p) => p.stealthAddress))).toEqual(new Set([p1.stealth.stealthAddress, p2.stealth.stealthAddress]));
    expect(progress.length).toBeGreaterThan(3); // chunked
    expect(s1.payments.every((p) => p.timestamp && p.sender === funded.address)).toBe(true);
    expect(s1.payments.find((p) => p.stealthAddress === p2.stealth.stealthAddress)!.decoded).toMatchObject({ kind: "erc20", token, amount: 5_000_000n });

    // Incremental: re-scanning finds nothing new and never duplicates; a new payment is picked up.
    const s2 = await scanForPayments({ client: evm.client, announcer, startBlock: 0n, keys: viewing(alice), chainId: localChain.id, state: s1 });
    expect(s2.payments).toHaveLength(2);
    const p3 = await pay(alice, { amount: 1n });
    const s3 = await scanForPayments({ client: evm.client, announcer, startBlock: 0n, keys: viewing(alice), chainId: localChain.id, state: s2 });
    expect(s3.payments).toHaveLength(3);
    expect(s3.payments[0]!.stealthAddress).toBe(p3.stealth.stealthAddress); // newest first
    expect(s3.cursor).toBe(await evm.client.getBlockNumber());
  });

  it("halves the range when the provider rejects large queries", async () => {
    const limited = {
      request: async (args: { method: "eth_getLogs"; params: [{ fromBlock: string; toBlock: string }] }) => {
        const [f] = args.params;
        if (BigInt(f.toBlock) - BigInt(f.fromBlock) > 1000n) throw new Error("query returned more than 10000 results / block range too large");
        return evm.request(args as { method: string; params?: unknown[] });
      },
    };
    const all = await fetchAnnouncements(limited, { announcer, from: 0n, to: 5000n, initialChunk: 1_000_000n });
    const direct = await fetchAnnouncements(evm.client, { announcer, from: 0n, to: 5000n });
    expect(all.length).toBe(direct.length);
    expect(all.length).toBeGreaterThan(0);
  });

  it("verifies receipts for unannounced payments and rejects foreign ones", async () => {
    const plan = await pay(alice, { amount: parseEther("0.5"), announce: false });
    const r = decodeReceipt(encodeReceipt({ ...plan.receipt }));
    const payment = await paymentFromReceipt(evm.client, r, viewing(alice));
    expect(payment.stealthAddress).toBe(plan.stealth.stealthAddress);
    expect(payment.source).toBe("receipt");
    await expect(paymentFromReceipt(evm.client, r, viewing(bob))).rejects.toThrow(/not addressed to your identity/);
  });

  it("an exported viewing key (watch-only) sees the same payments as the full key", async () => {
    const full = await scanForPayments({ client: evm.client, announcer, startBlock: 0n, keys: viewing(alice), chainId: localChain.id });
    const watch = await scanForPayments({ client: evm.client, announcer, startBlock: 0n, keys: { viewingPrivateKey: alice.viewingPrivateKey, spendingPublicKey: alice.spendingPublicKey }, chainId: localChain.id });
    expect(watch.payments.map((p) => p.id)).toEqual(full.payments.map((p) => p.id));
  });
});

describe("collection (sweeping)", () => {
  it("sweeps a native payment to a fresh wallet with exact gas accounting", async () => {
    const plan = await pay(alice, { amount: parseEther("1") });
    const key = computeStealthPrivateKey({ ephemeralPublicKey: plan.stealth.ephemeralPublicKey, ...alice });
    const fresh = privateKeyToAccount(generatePrivateKey()).address;
    const quote = await quoteNativeSweep(evm.client as PublicClient, plan.stealth.stealthAddress, fresh);
    expect(quote.deliverable).toBeGreaterThan(0n);

    const res = await sweepStealthAddress({ client: evm.client as PublicClient, transport: custom({ request: evm.request }), chain: localChain, stealthPrivateKey: key, to: fresh });
    expect(res.steps.map((s) => s.kind)).toEqual(["native"]);
    const received = await evm.client.getBalance({ address: fresh });
    expect(received).toBe(res.steps[0]!.amount);
    expect(received + res.steps[0]!.fee! + res.dust).toBe(parseEther("1"));
    const threshold = 21_000n * (await evm.client.getGasPrice()) * 2n;
    expect(res.dust).toBeLessThan(threshold);
    const after = await loadHoldings(evm.client, [{ id: "x", stealthAddress: plan.stealth.stealthAddress, ephemeralPublicKey: plan.stealth.ephemeralPublicKey, sharedSecretHash: plan.stealth.sharedSecretHash, decoded: { viewTag: 0, kind: "native" }, source: "announcement" }], { dustThreshold: threshold });
    expect(after[0]!.sweepable).toBe(false);
  });

  it("sweeps tokens first using the attached gas allowance, then the remaining HYPE", async () => {
    const plan = await pay(alice, { amount: 7_000_000n, token, stipend: parseEther("0.01") });
    const key = computeStealthPrivateKey({ ephemeralPublicKey: plan.stealth.ephemeralPublicKey, ...alice });
    const fresh = privateKeyToAccount(generatePrivateKey()).address;
    const holdings = await loadHoldings(evm.client, (await scanForPayments({ client: evm.client, announcer, startBlock: 0n, keys: viewing(alice), chainId: localChain.id })).payments);
    const h = holdings.find((x) => x.stealthAddress === plan.stealth.stealthAddress)!;
    expect(h.tokens).toEqual([{ token: token.toLowerCase(), balance: 7_000_000n }]);
    expect(h.native).toBe(parseEther("0.01"));
    expect(h.sweepable).toBe(true);

    const res = await sweepStealthAddress({ client: evm.client as PublicClient, transport: custom({ request: evm.request }), chain: localChain, stealthPrivateKey: key, to: fresh, tokens: [token] });
    expect(res.steps.map((s) => s.kind)).toEqual(["token", "native"]);
    expect(await evm.client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [fresh] })).toBe(7_000_000n);
    expect(await evm.client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [plan.stealth.stealthAddress] })).toBe(0n);
    expect(await evm.client.getBalance({ address: fresh })).toBeGreaterThan(0n);
  });

  it("fails clearly when a token payment has no gas allowance", async () => {
    const plan = await pay(alice, { amount: 1_000_000n, token, stipend: 0n });
    const key = computeStealthPrivateKey({ ephemeralPublicKey: plan.stealth.ephemeralPublicKey, ...alice });
    const err = await sweepStealthAddress({ client: evm.client as PublicClient, transport: custom({ request: evm.request }), chain: localChain, stealthPrivateKey: key, to: funded.address, tokens: [token] }).catch((e) => e);
    expect(err).toBeInstanceOf(SweepError);
    expect((err as SweepError).message).toMatch(/gas|fund/i);
  });

  it("refuses to sweep to the stealth address itself", async () => {
    const plan = await pay(alice, { amount: 10n ** 15n });
    const key = computeStealthPrivateKey({ ephemeralPublicKey: plan.stealth.ephemeralPublicKey, ...alice });
    await expect(
      sweepStealthAddress({ client: evm.client as PublicClient, transport: custom({ request: evm.request }), chain: localChain, stealthPrivateKey: key, to: plan.stealth.stealthAddress }),
    ).rejects.toThrow(/itself/);
  });
});
