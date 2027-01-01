import { readFileSync } from "node:fs";
import solc from "solc";
import { createPublicClient, createWalletClient, custom, hexToBytes, keccak256, type Abi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { beforeAll, describe, expect, it } from "vitest";
import { ALGORITHMS, ALGORITHM_IDS, type AlgorithmId } from "@/lib/pqc/algorithms";
import { toHex } from "@/lib/pqc/encoding";
import { engine } from "@/lib/pqc/engine";
import { xlayerMainnet, xlayerTestnet } from "@/lib/xlayer/chains";
import { decodePrecompileOutput, encodePrecompileInput, probeNetwork, verifyReadOnly, type SignedTriple } from "@/lib/xlayer/precompile";
import { explainTxError, isGenuineVerifier, readVerificationEvent, verifierArgs } from "@/lib/xlayer/verifier";
import { qryptVerifierAbi as abi, qryptVerifierBytecode as bytecode } from "@/lib/xlayer/verifier-artifact";
import { createLocalXLayer } from "./local-evm";

const payload = new Uint8Array(32).fill(7);
const triples = Object.fromEntries(
  ALGORITHM_IDS.map((alg) => {
    const k = engine.generate(alg);
    return [alg, { publicKey: k.publicKey, payload, signature: engine.sign(alg, k.secretKey, payload) }];
  }),
) as Record<AlgorithmId, SignedTriple>;
const tampered = (t: SignedTriple): SignedTriple => ({ ...t, payload: new Uint8Array(32).fill(8) });

async function setup(opts?: { precompiles?: boolean }) {
  const evm = await createLocalXLayer(opts);
  const transport = custom({ request: ({ method, params }) => evm.rpc(method, params as unknown[]) }, { retryCount: 0 });
  const client = createPublicClient({ chain: xlayerTestnet, transport, pollingInterval: 10 });
  const account = privateKeyToAccount(`0x${"11".repeat(32)}`);
  const wallet = createWalletClient({ chain: xlayerTestnet, transport, account });
  await evm.fund(account.address);
  const deploy = async () => {
    const receipt = await client.waitForTransactionReceipt({ hash: await wallet.deployContract({ abi, bytecode }) });
    return receipt.contractAddress!;
  };
  return { evm, client, wallet, account, deploy };
}

describe("precompile encoding", () => {
  it("orders fields as each precompile expects", () => {
    const m = triples["ML-DSA-65"];
    expect(encodePrecompileInput("ML-DSA-65", m)).toBe(`0x${[m.publicKey, m.signature, m.payload].map((b) => toHex(b).slice(2)).join("")}`);
    const s = triples["SLH-DSA-SHA2-128s"];
    expect(encodePrecompileInput("SLH-DSA-SHA2-128s", s)).toBe(`0x${[s.publicKey, s.payload, s.signature].map((b) => toHex(b).slice(2)).join("")}`);
  });
  it("treats an empty or unknown result as an error, never as a verdict", () => {
    expect(() => decodePrecompileOutput("0x")).toThrow(/not active/);
    expect(() => decodePrecompileOutput(undefined)).toThrow(/not active/);
    expect(() => decodePrecompileOutput(`0x${"0".repeat(63)}2`)).toThrow(/cannot be trusted/);
  });
});

describe("read-only verification", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  beforeAll(async () => void (ctx = await setup()));

  it.each(ALGORITHM_IDS)("%s: accepts valid and rejects tampered", async (alg) => {
    expect((await verifyReadOnly(ctx.client, xlayerTestnet, alg, triples[alg])).valid).toBe(true);
    expect((await verifyReadOnly(ctx.client, xlayerTestnet, alg, tampered(triples[alg]))).valid).toBe(false);
  });
  it("refuses an endpoint for a different chain", async () => {
    await expect(verifyReadOnly(ctx.client, xlayerMainnet, "ML-DSA-65", triples["ML-DSA-65"])).rejects.toThrow(/reports chain ID 1952/);
  });
  it("reports an unreachable endpoint", async () => {
    const dead = createPublicClient({ chain: xlayerTestnet, transport: custom({ request: () => Promise.reject(new Error("down")) }, { retryCount: 0 }) });
    await expect(verifyReadOnly(dead, xlayerTestnet, "ML-DSA-65", triples["ML-DSA-65"])).rejects.toThrow(/Could not reach/);
    expect(await probeNetwork(dead, xlayerTestnet)).toEqual({ reachable: false });
  });
  it("detects active and missing precompiles", async () => {
    expect((await probeNetwork(ctx.client, xlayerTestnet)).precompiles).toEqual({ "ML-DSA-65": "active", "SLH-DSA-SHA2-128s": "active" });
    const without = await setup({ precompiles: false });
    expect((await probeNetwork(without.client, xlayerTestnet)).precompiles).toEqual({ "ML-DSA-65": "inactive", "SLH-DSA-SHA2-128s": "inactive" });
    await expect(verifyReadOnly(without.client, xlayerTestnet, "ML-DSA-65", triples["ML-DSA-65"])).rejects.toThrow(/not active/);
  });
});

describe("QryptVerifier contract", () => {
  let ctx: Awaited<ReturnType<typeof setup>>;
  let address: Hex;
  beforeAll(async () => {
    ctx = await setup();
    address = await ctx.deploy();
  });
  const verify = (args: ReturnType<typeof verifierArgs>) => ctx.client.readContract({ address, abi, functionName: "verify", args });
  const errorName = (p: Promise<unknown>) => p.then(() => "none", (e) => explainTxError(e).code);

  it("is recognised by its bytecode", async () => {
    expect(await isGenuineVerifier(ctx.client, address)).toBe(true);
    expect(await isGenuineVerifier(ctx.client, ctx.account.address)).toBe(false);
  });
  it.each(ALGORITHM_IDS)("%s: records a valid signature with a matching event", async (alg) => {
    const t = triples[alg];
    const hash = await ctx.wallet.writeContract({ address, abi, functionName: "verifyAndRecord", args: verifierArgs(alg, t) });
    const receipt = await ctx.client.waitForTransactionReceipt({ hash });
    expect(receipt.status).toBe("success");
    expect(readVerificationEvent(receipt, address, alg, t)).toEqual({
      submitter: ctx.account.address,
      algorithm: ALGORITHMS[alg].contractId,
      messageHash: keccak256(t.payload),
      publicKeyHash: keccak256(t.publicKey),
    });
    expect(readVerificationEvent(receipt, address, alg, tampered(t))).toBeNull();
    expect(readVerificationEvent(receipt, ctx.account.address, alg, t)).toBeNull();
  });
  it.each(ALGORITHM_IDS)("%s: returns false from verify and reverts verifyAndRecord when tampered", async (alg) => {
    const args = verifierArgs(alg, tampered(triples[alg]));
    expect(await verify(args)).toBe(false);
    expect(await errorName(ctx.client.simulateContract({ address, abi, functionName: "verifyAndRecord", args }))).toBe("SignatureRejected");
  });
  it("mines a reverted transaction with no event when a bad signature is forced through", async () => {
    const args = verifierArgs("ML-DSA-65", tampered(triples["ML-DSA-65"]));
    const hash = await ctx.wallet.writeContract({ address, abi, functionName: "verifyAndRecord", args, gas: 2_000_000n });
    const receipt = await ctx.client.waitForTransactionReceipt({ hash });
    expect(receipt.status).toBe("reverted");
    expect(receipt.logs).toEqual([]);
  });
  it("accepts ML-DSA messages of any length", async () => {
    const k = engine.generate("ML-DSA-65");
    for (const msg of [new Uint8Array(0), new Uint8Array(777).fill(3)]) {
      const t = { publicKey: k.publicKey, payload: msg, signature: engine.sign("ML-DSA-65", k.secretKey, msg) };
      expect(await verify(verifierArgs("ML-DSA-65", t))).toBe(true);
    }
  });
  it("validates its input", async () => {
    const [id, pk, msg, sig] = verifierArgs("ML-DSA-65", triples["ML-DSA-65"]);
    const [sid, spk, smsg, ssig] = verifierArgs("SLH-DSA-SHA2-128s", triples["SLH-DSA-SHA2-128s"]);
    expect(await errorName(verify([3 as 1, pk, msg, sig]))).toBe("UnsupportedAlgorithm");
    expect(await errorName(verify([id, "0x00", msg, sig]))).toBe("InvalidPublicKeyLength");
    expect(await errorName(verify([id, pk, msg, "0x00"]))).toBe("InvalidSignatureLength");
    expect(await errorName(verify([sid, "0x00", smsg, ssig]))).toBe("InvalidPublicKeyLength");
    expect(await errorName(verify([sid, spk, "0x00", ssig]))).toBe("InvalidMessageLength");
    expect(await errorName(verify([sid, spk, smsg, "0x00"]))).toBe("InvalidSignatureLength");
  });
  it("PqGate example: approves once per signature and rejects replays and other keys", async () => {
    const content = readFileSync(new URL("../examples/PqGate.sol", import.meta.url), "utf8");
    const settings = { evmVersion: "shanghai", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } };
    const out = JSON.parse(solc.compile(JSON.stringify({ language: "Solidity", sources: { "a.sol": { content } }, settings }))).contracts["a.sol"].PqGate;
    const gateAbi = out.abi as Abi;
    const k = engine.generate("ML-DSA-65");
    const pk = toHex(k.publicKey);
    const deployed = await ctx.wallet.deployContract({ abi: gateAbi, bytecode: `0x${out.evm.bytecode.object}`, args: [address, keccak256(pk)] });
    const gate = (await ctx.client.waitForTransactionReceipt({ hash: deployed })).contractAddress!;
    const action = keccak256("0x01");
    const message = (await ctx.client.readContract({ address: gate, abi: gateAbi, functionName: "messageFor", args: [action] })) as Hex;
    const sig = toHex(engine.sign("ML-DSA-65", k.secretKey, hexToBytes(message)));
    const call = { address: gate, abi: gateAbi, functionName: "approve", args: [action, pk, sig] };
    const receipt = await ctx.client.waitForTransactionReceipt({ hash: await ctx.wallet.writeContract(call) });
    expect(receipt.status).toBe("success");
    expect(receipt.logs).toHaveLength(1);
    await expect(ctx.client.simulateContract(call)).rejects.toThrow(/BadSignature/);
    await expect(ctx.client.simulateContract({ ...call, args: [action, toHex(triples["ML-DSA-65"].publicKey), sig] })).rejects.toThrow(/WrongKey/);
  });
  it("fails closed where the precompiles do not exist", async () => {
    const without = await setup({ precompiles: false });
    const at = await without.deploy();
    const call = without.client.readContract({ address: at, abi, functionName: "verify", args: verifierArgs("ML-DSA-65", triples["ML-DSA-65"]) });
    expect(await errorName(call)).toBe("PrecompileUnavailable");
  });
});
