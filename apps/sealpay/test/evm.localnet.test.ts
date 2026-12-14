/**
 * Base envelopes end-to-end against a local EVM node with real transactions.
 * Run: npx hardhat node (chain id 31337, port 8545), then pnpm test:localnet
 * test/fixtures/Token.sol is a 6-decimal stand-in for USDC (compiled into token.json).
 */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { type Address, createWalletClient, erc20Abi, http, parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { newEnvelopeSeed } from "../src/lib/envelope";
import { AlreadyOpenedError, evmAccount, evmChain, evmClient, fundCalls, gasReserve, openEvmEnvelope, readEvmEnvelope } from "../src/lib/evm";

const chain = evmChain(31337, process.env.LOCAL_EVM_RPC ?? "http://127.0.0.1:8545");
const client = evmClient(chain);
// Hardhat's first default account (a public test key).
const sender = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const wallet = createWalletClient({ chain, transport: http(), account: sender });
const token = JSON.parse(readFileSync(new URL("./fixtures/token.json", import.meta.url), "utf8"));
let usdc: Address;

async function seal(asset: "USDC" | "ETH", units: bigint) {
  const seed = newEnvelopeSeed();
  const env = evmAccount(seed).address;
  const reserve = await gasReserve(client, asset, usdc);
  for (const c of fundCalls(env, asset, units, reserve, usdc)) {
    const hash = await wallet.sendTransaction({ to: c.to, value: c.value, data: "data" in c ? c.data : undefined });
    await client.waitForTransactionReceipt({ hash });
  }
  return { seed, env, reserve };
}
const usdcOf = (a: Address) => client.readContract({ address: usdc, abi: erc20Abi, functionName: "balanceOf", args: [a] });

beforeAll(async () => {
  const hash = await wallet.deployContract({ abi: token.abi, bytecode: token.bytecode, args: [10_000_000_000n] });
  usdc = (await client.waitForTransactionReceipt({ hash })).contractAddress!;
});

describe("Base envelope", () => {
  it("USDC: opens into a wallet with no ETH; the envelope pays the gas", async () => {
    const { seed, env } = await seal("USDC", 25_000_000n);
    expect(await readEvmEnvelope(client, env, usdc)).toMatchObject({ status: "sealed", asset: "USDC", units: 25_000_000n });
    const me = privateKeyToAccount(generatePrivateKey()).address;
    const res = await openEvmEnvelope(client, seed, me, usdc);
    expect(res).toMatchObject({ asset: "USDC", units: 25_000_000n });
    expect(await usdcOf(me)).toBe(25_000_000n);
    expect(await client.getBalance({ address: me })).toBeGreaterThan(0n); // the unused reserve
    expect(await client.getBalance({ address: env })).toBe(0n); // no L1 fee locally, so nothing left
    expect((await readEvmEnvelope(client, env, usdc)).status).toBe("opened");
    await expect(openEvmEnvelope(client, seed, me, usdc)).rejects.toBeInstanceOf(AlreadyOpenedError);
  });

  it("ETH: the recipient gets the amount plus what's left of the reserve", async () => {
    const amount = parseEther("0.05");
    const { seed, env, reserve } = await seal("ETH", amount);
    const me = privateKeyToAccount(generatePrivateKey()).address;
    const res = await openEvmEnvelope(client, seed, me, usdc);
    const got = await client.getBalance({ address: me });
    expect(got).toBe(res.units);
    expect(got).toBeGreaterThan(amount);
    expect(got).toBeLessThan(amount + reserve);
    expect(await client.getBalance({ address: env })).toBe(0n);
  });

  it("two people opening at once: one gets it, the other is told it's taken", async () => {
    const { seed } = await seal("USDC", 1_000_000n);
    const [a, b] = [privateKeyToAccount(generatePrivateKey()).address, privateKeyToAccount(generatePrivateKey()).address];
    const r = await Promise.allSettled([openEvmEnvelope(client, seed, a, usdc), openEvmEnvelope(client, seed, b, usdc)]);
    const paid = (await usdcOf(a)) + (await usdcOf(b));
    expect(paid).toBe(1_000_000n);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });

  it("the sender can take it back", async () => {
    const { seed } = await seal("USDC", 2_000_000n);
    const before = await usdcOf(sender.address);
    await openEvmEnvelope(client, seed, sender.address, usdc);
    expect((await usdcOf(sender.address)) - before).toBe(2_000_000n);
  });
});
