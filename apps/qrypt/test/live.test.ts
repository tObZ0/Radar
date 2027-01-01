import { decodeErrorResult, encodeFunctionData, decodeFunctionResult, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { ALGORITHM_IDS, type AlgorithmId } from "@/lib/pqc/algorithms";
import { engine } from "@/lib/pqc/engine";
import { xlayerMainnet, xlayerTestnet } from "@/lib/xlayer/chains";
import { probeNetwork, readClient, verifyReadOnly } from "@/lib/xlayer/precompile";
import { verifierArgs } from "@/lib/xlayer/verifier";
import { qryptVerifierAbi as abi, qryptVerifierRuntimeBytecode as code } from "@/lib/xlayer/verifier-artifact";

/** Runs against the real public networks. Read-only: nothing is deployed or sent. */
describe.runIf(process.env.LIVE_RPC === "1")("live X Layer", () => {
  const client = readClient(xlayerTestnet);
  const payload = crypto.getRandomValues(new Uint8Array(32));
  const fresh = (alg: AlgorithmId) => {
    const k = engine.generate(alg);
    return { publicKey: k.publicKey, payload, signature: engine.sign(alg, k.secretKey, payload) };
  };

  it("testnet has the right chain ID and both precompiles work", async () => {
    const s = await probeNetwork(client, xlayerTestnet);
    expect(s).toMatchObject({ reachable: true, chainId: 1952, precompiles: { "ML-DSA-65": "active", "SLH-DSA-SHA2-128s": "active" } });
  });

  it.each(ALGORITHM_IDS)("%s: testnet agrees with local verification on a fresh signature", async (alg) => {
    const t = fresh(alg);
    expect((await verifyReadOnly(client, xlayerTestnet, alg, t)).valid).toBe(true);
    const bad = { ...t, signature: t.signature.slice() };
    bad.signature[100]! ^= 1;
    expect((await verifyReadOnly(client, xlayerTestnet, alg, bad)).valid).toBe(false);
  });

  // eth_call with a state override runs our compiled contract on the real node against the
  // real precompiles, without deploying it.
  it.each(ALGORITHM_IDS)("%s: the contract works on testnet's own EVM (state override)", async (alg) => {
    const at: Hex = "0x00000000000000000000000000000000000c0de1";
    const t = fresh(alg);
    const call = (functionName: "verify" | "verifyAndRecord", args: ReturnType<typeof verifierArgs>) =>
      client.call({ to: at, data: encodeFunctionData({ abi, functionName, args }), stateOverride: [{ address: at, code }] });
    const good = verifierArgs(alg, t);
    const bad = verifierArgs(alg, { ...t, payload: new Uint8Array(32) });
    expect(decodeFunctionResult({ abi, functionName: "verify", data: (await call("verify", good)).data! })).toBe(true);
    expect(decodeFunctionResult({ abi, functionName: "verify", data: (await call("verify", bad)).data! })).toBe(false);
    await expect(call("verifyAndRecord", good)).resolves.toBeDefined();
    const error = await call("verifyAndRecord", bad).then(() => null, (e) => e);
    const data = error.walk((e: { data?: unknown }) => typeof e.data === "string" && e.data.startsWith("0x"))?.data as Hex;
    expect(decodeErrorResult({ abi, data }).errorName).toBe("SignatureRejected");
  });

  it("reports what mainnet does (informational)", async () => {
    const s = await probeNetwork(readClient(xlayerMainnet), xlayerMainnet);
    console.log("mainnet probe:", s);
    expect(s.chainId).toBe(196);
  });
});
