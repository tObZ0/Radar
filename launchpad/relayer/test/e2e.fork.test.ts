/**
 * Full private-launch flow against an anvil fork of Elysium mainnet (chain 99901), with:
 *   - the protocol deployed by contracts/script/Deploy.s.sol (linked to the canonical PoseidonT3 on Elysium),
 *   - real Semaphore v4 proofs from the official depth-20 artifacts,
 *   - the real relayer over HTTP with the Postgres job store.
 * Run: anvil --fork-url https://rpc.elysium.kinetiq.xyz & ; deploy (see TESTING.md) ; pnpm --filter @nocturne/relayer test
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import type { AddressInfo } from "node:net";
import {
  createPublicClient,
  createWalletClient,
  createTestClient,
  http,
  parseEther,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  createNote,
  elysiumChain,
  fetchPoolLeaves,
  launchDigest,
  launchTypedData,
  launchpadAbi,
  proveLaunch,
  shieldedPoolAbi,
  launchTokenAbi,
  encodeNote,
  decodeNote,
  type Authorization,
  type LaunchConfig,
} from "@nocturne/sdk";
import { Relayer } from "../src/relayer.js";
import { createRelayerServer } from "../src/server.js";
import { MemoryStore, PgStore, type JobStore } from "../src/store.js";
import { localArtifacts } from "../../sdk/scripts/artifacts.js";

const RPC = process.env.FORK_RPC_URL ?? "http://127.0.0.1:8545";
const DEPLOYMENT = new URL("../../contracts/deployments/99901.local.json", import.meta.url);
const enabled = existsSync(DEPLOYMENT);

// Fresh random keys every run. Never use anvil's well-known keys on an Elysium fork: those addresses
// carry real EIP-7702 sweeper delegations on mainnet that forward any HYPE they receive.
const RELAYER_PK = generatePrivateKey();
const FUNDER_PK = generatePrivateKey();
const OTHER_PK = generatePrivateKey();

describe.skipIf(!enabled)("private launch on Elysium fork", () => {
  const deployment = enabled ? JSON.parse(readFileSync(DEPLOYMENT, "utf8")) : null;
  const chain = elysiumChain({ rpcUrl: RPC });
  const pub = createPublicClient({ chain, transport: http(RPC) }) as PublicClient;
  const test = createTestClient({ chain, transport: http(RPC), mode: "anvil" });
  const funder = privateKeyToAccount(FUNDER_PK);
  const funderWallet = createWalletClient({ chain, transport: http(RPC), account: funder });
  const otherWallet = createWalletClient({ chain, transport: http(RPC), account: privateKeyToAccount(OTHER_PK) });
  const identity = privateKeyToAccount(generatePrivateKey()); // pseudonymous launch identity, never funded
  const payout = privateKeyToAccount(generatePrivateKey()).address; // fresh payout address
  let store: JobStore;
  let base = "";
  let server: ReturnType<typeof createRelayerServer>;
  let relayer: Relayer;
  let launchId = 0n;
  let launchTx: Hex;
  let pool: Address;

  beforeAll(async () => {
    expect(await pub.getChainId()).toBe(99901);
    pool = deployment.pools[1]; // 10 HYPE pool
    for (const pk of [RELAYER_PK, FUNDER_PK, OTHER_PK]) {
      await test.setBalance({ address: privateKeyToAccount(pk).address, value: parseEther("1000") });
    }
    store = process.env.DATABASE_URL ? new PgStore(process.env.DATABASE_URL) : new MemoryStore();
    await store.init();
    relayer = new Relayer(
      {
        rpcUrl: RPC,
        privateKey: RELAYER_PK,
        deployment,
        port: 0,
        feeMarginBps: 2000n,
        minFeeWei: parseEther("0.001"),
        corsOrigin: "*",
      },
      store,
    );
    server = createRelayerServer(relayer, "*");
    await new Promise<void>((r) => server.listen(0, r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server?.close();
    await store?.close();
  });

  async function post(path: string, body: unknown) {
    const r = await fetch(base + path, { method: "POST", body: JSON.stringify(body, (_, v) => (typeof v === "bigint" ? v.toString() : v)) });
    return { status: r.status, body: (await r.json()) as Record<string, string> };
  }

  async function waitJob(id: string) {
    for (let i = 0; i < 120; i++) {
      const j = (await (await fetch(`${base}/v1/jobs/${id}`)).json()) as Record<string, string>;
      if (j.status === "confirmed" || j.status === "failed") return j;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error("job timeout");
  }

  async function buildRequest(noteText: string, nonce: bigint, overrides: Partial<LaunchConfig> = {}, fee?: bigint) {
    const note = decodeNote(noteText);
    const leaves = await fetchPoolLeaves(pub, note.pool, BigInt(deployment.startBlock));
    const quote = (await (await fetch(`${base}/v1/quote`)).json()) as { fee: string };
    const c: LaunchConfig = {
      name: "Quiet Token",
      symbol: "QUIET",
      totalSupply: parseEther("1000000000"),
      devAllocationBps: 300,
      bondAmount: parseEther("2"),
      lockDuration: 30n * 86400n,
      payout,
      ...overrides,
    };
    const block = await pub.getBlock();
    const a: Authorization = {
      identity: identity.address,
      identityNonce: nonce,
      pool: note.pool,
      relayer: relayer.account.address,
      relayerFee: fee ?? BigInt(quote.fee),
      deadline: block.timestamp + 3600n,
    };
    const digest = launchDigest(99901, deployment.launchpad, c, a);
    const signature = await identity.signTypedData(launchTypedData(99901, deployment.launchpad, c, a));
    const { proof } = await proveLaunch(note, leaves, digest, localArtifacts());
    return { config: c, authorization: a, proof, signature };
  }

  let noteText = "";

  it("deposits from the primary wallet into the shielded pool", async () => {
    const denom = (await pub.readContract({ address: pool, abi: shieldedPoolAbi, functionName: "denomination" })) as bigint;
    expect(denom).toBe(parseEther("10"));
    const note = createNote(99901, pool, denom);
    noteText = encodeNote(note);
    const h = await funderWallet.writeContract({ address: pool, abi: shieldedPoolAbi, functionName: "deposit", args: [BigInt(note.commitment)], value: denom });
    await pub.waitForTransactionReceipt({ hash: h });
    // unrelated depositors grow the anonymity set
    for (let i = 0; i < 2; i++) {
      const other = createNote(99901, pool, denom);
      const h2 = await otherWallet.writeContract({ address: pool, abi: shieldedPoolAbi, functionName: "deposit", args: [BigInt(other.commitment)], value: denom });
      await pub.waitForTransactionReceipt({ hash: h2 });
    }
    expect(await pub.readContract({ address: pool, abi: shieldedPoolAbi, functionName: "hasCommitment", args: [BigInt(note.commitment)] })).toBe(true);
  });

  it("rejects a fee below the relayer's simulated cost", async () => {
    const req = await buildRequest(noteText, 0n, {}, 1n);
    const r = await post("/v1/launch", req);
    expect(r.status).toBe(402);
  });

  it("launches through the relayer with a real proof", async () => {
    const req = await buildRequest(noteText, 0n);
    const r = await post("/v1/launch", req);
    expect(r.status, JSON.stringify(r.body)).toBe(202);
    const job = await waitJob(r.body.id!);
    expect(job.status, job.error).toBe("confirmed");
    launchId = BigInt(job.launchId!);
    launchTx = job.txHash as Hex;

    const l = (await pub.readContract({ address: deployment.launchpad, abi: launchpadAbi, functionName: "getLaunch", args: [launchId] })) as {
      token: Address; identity: Address; payout: Address; bondAmount: bigint; status: number;
    };
    expect(l.identity).toBe(identity.address);
    expect(l.payout).toBe(payout);
    expect(l.bondAmount).toBe(parseEther("2"));
    expect(l.status).toBe(1);
    expect(await pub.readContract({ address: l.token, abi: launchTokenAbi, functionName: "symbol" })).toBe("QUIET");
  });

  it("privacy: the funding wallet never appears in the launch transaction", async () => {
    const tx = await pub.getTransaction({ hash: launchTx });
    const receipt = await pub.getTransactionReceipt({ hash: launchTx });
    expect(tx.from.toLowerCase()).toBe(relayer.account.address.toLowerCase());
    const needle = funder.address.slice(2).toLowerCase();
    expect(tx.input.toLowerCase()).not.toContain(needle);
    for (const log of receipt.logs) {
      expect(log.data.toLowerCase()).not.toContain(needle);
      for (const t of log.topics) expect(t.toLowerCase()).not.toContain(needle);
    }
    // the identity key never sent a transaction and never held gas
    expect(await pub.getTransactionCount({ address: identity.address })).toBe(0);
    expect(await pub.getBalance({ address: identity.address })).toBe(0n);
  });

  it("blocks replays: relayer dedupe and on-chain nullifier", async () => {
    const again = await buildRequest(noteText, 1n, { symbol: "TWICE" });
    const r = await post("/v1/launch", again);
    expect(r.status).toBe(422);
    expect(r.body.error).toContain("NullifierAlreadySpent");
  });

  it("refuses to release early, then releases the bond to the payout address after the lock", async () => {
    const early = await post("/v1/release", { launchId: launchId.toString() });
    expect(early.status).toBe(422);
    expect(early.body.error).toContain("StillLocked");

    await test.increaseTime({ seconds: 30 * 86400 + 1 });
    await test.mine({ blocks: 1 });
    const r = await post("/v1/release", { launchId: launchId.toString() });
    expect(r.status).toBe(202);
    const job = await waitJob(r.body.id!);
    expect(job.status, job.error).toBe("confirmed");
    expect(await pub.getBalance({ address: payout })).toBe(parseEther("2"));
    const l = (await pub.readContract({ address: deployment.launchpad, abi: launchpadAbi, functionName: "getLaunch", args: [launchId] })) as { status: number };
    expect(l.status).toBe(2); // Released
  });
});
