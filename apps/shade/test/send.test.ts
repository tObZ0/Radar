import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createWalletClient, custom, encodeFunctionData, parseEther, type Address, type Hex, type PublicClient } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  SCHEME_ID_SECP256K1,
  computeStealthPrivateKey,
  encodeMetaAddress,
  erc20Abi,
  erc6538RegistryAbi,
  findOwnAnnouncements,
  invoiceTag,
  keysFromPrivateKeys,
  metaAddressOf,
  parseAnnouncementLog,
  randomPrivateKey,
  type StealthKeys,
} from "@shade/stealth";
import { funded, localChain, startEvm, type LocalEvm } from "@shade/stealth/testing";
import { buildPaymentPlan } from "@/lib/send/plan";
import { executePlan, PaymentExecutionError } from "@/lib/send/execute";
import { estimatePlanFees, suggestGasStipend } from "@/lib/send/fees";
import { resolveRecipient, RecipientError } from "@/lib/send/recipient";

let evm: LocalEvm;
let announcer: Address;
let registry: Address;
let token: Address;
let recipient: StealthKeys;

async function announcementsFor(keys: StealthKeys) {
  const logs = await evm.client.getLogs({ address: announcer, fromBlock: 0n, toBlock: "latest" });
  return findOwnAnnouncements(logs.map((l) => parseAnnouncementLog(l)!).filter(Boolean), keys);
}

beforeAll(async () => {
  evm = await startEvm();
  ({ announcer, registry } = await evm.deployCanonical());
  token = await evm.deployToken();
  recipient = keysFromPrivateKeys(randomPrivateKey(), randomPrivateKey());
});
afterAll(async () => evm?.close());

describe("private send (local EVM, canonical contracts)", () => {
  it("native payment: funds land at a fresh address, announcement is discoverable, key controls it", async () => {
    const plan = buildPaymentPlan({ chainId: localChain.id, meta: metaAddressOf(recipient), asset: { kind: "native" }, amount: parseEther("1.25"), announcer });
    expect(plan.calls.map((c) => c.kind)).toEqual(["native-transfer", "announce"]);

    const fees = await estimatePlanFees(evm.client, funded.address, plan);
    expect(fees.maxNetworkFee).toBeGreaterThan(0n);

    const progress: string[] = [];
    const { mode, hashes } = await executePlan({ wallet: evm.wallet, client: evm.client, account: funded, chain: localChain, plan, onProgress: (p) => progress.push(`${p.index}:${p.phase}`) });
    expect(mode).toBe("sequential");
    expect(hashes).toHaveLength(2);
    expect(progress).toEqual(["0:awaiting-signature", "0:submitted", "0:confirmed", "1:awaiting-signature", "1:submitted", "1:confirmed"]);

    expect(await evm.client.getBalance({ address: plan.stealth.stealthAddress })).toBe(parseEther("1.25"));

    const mine = await announcementsFor(recipient);
    const found = mine.find((a) => a.stealthAddress === plan.stealth.stealthAddress)!;
    expect(found).toBeDefined();
    expect(found.caller).toBe(funded.address);
    expect(found.decoded).toMatchObject({ kind: "native", amount: parseEther("1.25") });

    const key = computeStealthPrivateKey({ ephemeralPublicKey: found.ephemeralPublicKey, ...recipient });
    expect(privateKeyToAccount(key).address).toBe(plan.stealth.stealthAddress);

    // An unrelated identity sees nothing.
    expect(await announcementsFor(keysFromPrivateKeys(randomPrivateKey(), randomPrivateKey()))).toEqual([]);
  });

  it("ERC-20 payment carries a HYPE gas allowance and spec metadata", async () => {
    const stipend = await suggestGasStipend(evm.client);
    expect(stipend).toBeGreaterThan(0n);
    const plan = buildPaymentPlan({ chainId: localChain.id, meta: metaAddressOf(recipient), asset: { kind: "erc20", token }, amount: 250_000_000n, stipend, announcer });
    expect(plan.calls.map((c) => c.kind)).toEqual(["token-transfer", "gas-stipend", "announce"]);
    await executePlan({ wallet: evm.wallet, client: evm.client, account: funded, chain: localChain, plan });

    const s = plan.stealth.stealthAddress;
    expect(await evm.client.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [s] })).toBe(250_000_000n);
    expect(await evm.client.getBalance({ address: s })).toBe(stipend);
    const found = (await announcementsFor(recipient)).find((a) => a.stealthAddress === s)!;
    expect(found.decoded).toMatchObject({ kind: "erc20", token, amount: 250_000_000n });
  });

  it("invoice payments carry a tag only the recipient can recompute", async () => {
    const invoiceId = `0x${"5a".repeat(16)}` as Hex;
    const plan = buildPaymentPlan({ chainId: localChain.id, meta: metaAddressOf(recipient), asset: { kind: "native" }, amount: 1000n, announcer, invoiceId });
    await executePlan({ wallet: evm.wallet, client: evm.client, account: funded, chain: localChain, plan });
    const found = (await announcementsFor(recipient)).find((a) => a.stealthAddress === plan.stealth.stealthAddress)!;
    expect(found.decoded.invoiceTag).toBe(invoiceTag(found.sharedSecretHash, invoiceId));
    expect(found.decoded.invoiceTag).not.toBe(invoiceTag(found.sharedSecretHash, `0x${"5b".repeat(16)}`));
  });

  it("a failing transfer stops the payment before anything is announced", async () => {
    const poor = privateKeyToAccount(generatePrivateKey());
    await evm.setBalance(poor.address, parseEther("1"));
    const wallet = createWalletClient({ chain: localChain, transport: custom({ request: evm.request }), account: poor });
    const before = (await evm.client.getLogs({ address: announcer, fromBlock: 0n })).length;
    const plan = buildPaymentPlan({ chainId: localChain.id, meta: metaAddressOf(recipient), asset: { kind: "erc20", token }, amount: 1n, stipend: 1n, announcer });
    const err = await executePlan({ wallet, client: evm.client, account: poor, chain: localChain, plan }).catch((e) => e);
    expect(err).toBeInstanceOf(PaymentExecutionError);
    expect((err as PaymentExecutionError).failedIndex).toBe(0);
    expect((await evm.client.getLogs({ address: announcer, fromBlock: 0n })).length).toBe(before);
  });

  it("rejects invalid plans", () => {
    expect(() => buildPaymentPlan({ chainId: 1, meta: metaAddressOf(recipient), asset: { kind: "native" }, amount: 0n, announcer })).toThrow(/greater than zero/);
  });
});

describe("recipient resolution", () => {
  it("resolves links and meta-addresses directly", async () => {
    const r = await resolveRecipient(`https://x.example/pay#to=st:elysium:${encodeMetaAddress(metaAddressOf(recipient))}`, {});
    expect(r.source).toBe("link");
    expect(r.meta).toEqual(metaAddressOf(recipient));
  });

  it("resolves a plain address through the ERC-6538 registry, and refuses unregistered ones", async () => {
    const holder = privateKeyToAccount(generatePrivateKey());
    await evm.setBalance(holder.address, parseEther("1"));
    const wallet = createWalletClient({ chain: localChain, transport: custom({ request: evm.request }), account: holder });
    const hash = await wallet.sendTransaction({
      to: registry,
      data: encodeFunctionData({ abi: erc6538RegistryAbi, functionName: "registerKeys", args: [SCHEME_ID_SECP256K1, encodeMetaAddress(metaAddressOf(recipient))] }),
    });
    await evm.client.waitForTransactionReceipt({ hash });

    const r = await resolveRecipient(holder.address.toLowerCase(), { client: evm.client as PublicClient, registry });
    expect(r).toMatchObject({ source: "registry", registrant: holder.address, meta: metaAddressOf(recipient) });

    await expect(resolveRecipient(funded.address, { client: evm.client as PublicClient, registry })).rejects.toThrow(RecipientError);
    await expect(resolveRecipient(funded.address, {})).rejects.toThrow(/registry is not available/);
  });
});
