import { createPublicClient, fallback, http, type Chain, type PublicClient } from "viem";
import * as ml from "xlayer-pqc/ml-dsa";
import * as slh from "xlayer-pqc/slh-dsa";
import { ALGORITHMS, ALGORITHM_IDS, type AlgorithmId } from "@/lib/pqc/algorithms";
import { fromHex, toHex } from "@/lib/pqc/encoding";
import { QryptError } from "@/lib/pqc/errors";

export interface SignedTriple {
  publicKey: Uint8Array;
  payload: Uint8Array;
  signature: Uint8Array;
}

export type ReadClient = Pick<PublicClient, "call" | "getChainId" | "getBlockNumber">;

const clients = new Map<number, PublicClient>();
export function readClient(chain: Chain): PublicClient {
  let client = clients.get(chain.id);
  if (!client) {
    client = createPublicClient({
      chain,
      transport: fallback(chain.rpcUrls.default.http.map((url) => http(url, { timeout: 10_000, retryCount: 1 }))),
    });
    clients.set(chain.id, client);
  }
  return client;
}

/** Packed (not ABI-encoded) precompile input. The two precompiles order the fields differently. */
export function encodePrecompileInput(algorithm: AlgorithmId, t: SignedTriple): `0x${string}` {
  return toHex(
    algorithm === "ML-DSA-65"
      ? ml.encodeVerifyInput(t.publicKey, t.signature, t.payload)
      : slh.encodeVerifyInput(t.publicKey, t.payload, t.signature),
  );
}

export function decodePrecompileOutput(data: `0x${string}` | undefined): boolean {
  if (!data || data === "0x") {
    throw new QryptError("PRECOMPILE_UNAVAILABLE", "The network returned an empty result, so the verification precompile is not active there. The signature was not checked.");
  }
  try {
    return ml.decodeOutput(data);
  } catch {
    throw new QryptError("UNEXPECTED_OUTPUT", "The network returned something other than the documented 0 or 1, so the result cannot be trusted.");
  }
}

export async function assertChain(client: Pick<PublicClient, "getChainId">, chain: Chain): Promise<void> {
  let id: number;
  try {
    id = await client.getChainId();
  } catch {
    throw new QryptError("RPC_UNREACHABLE", `Could not reach the ${chain.name} RPC endpoint. Check your connection and try again. The signature was not checked.`);
  }
  if (id !== chain.id) {
    throw new QryptError("WRONG_CHAIN", `The RPC endpoint reports chain ID ${id}, but ${chain.name} is ${chain.id}. The request was stopped.`);
  }
}

export interface ReadOnlyResult {
  valid: boolean;
  raw: `0x${string}`;
  blockNumber: bigint;
  inputBytes: number;
  ms: number;
}

/** eth_call to the precompile. Creates no transaction and costs nothing. */
export async function verifyReadOnly(client: ReadClient, chain: Chain, algorithm: AlgorithmId, t: SignedTriple): Promise<ReadOnlyResult> {
  const data = encodePrecompileInput(algorithm, t);
  await assertChain(client, chain);
  const started = performance.now();
  let raw: `0x${string}` | undefined;
  let blockNumber: bigint;
  try {
    // Pin the call to a block so that the block we display is the one that was used.
    blockNumber = await client.getBlockNumber();
    raw = (await client.call({ to: ALGORITHMS[algorithm].precompile, data, blockNumber })).data;
  } catch {
    throw new QryptError("RPC_ERROR", `The ${chain.name} RPC endpoint rejected or dropped the call. The signature was not checked.`);
  }
  const valid = decodePrecompileOutput(raw);
  return { valid, raw: raw!, blockNumber, inputBytes: (data.length - 2) / 2, ms: performance.now() - started };
}

export type PrecompileStatus = "active" | "inactive" | "misbehaving" | "unreachable";

/**
 * Sends one known-good signature and the same one with a single bit flipped. The precompile
 * counts as active only if it accepts the first and rejects the second.
 */
export async function probePrecompile(client: Pick<PublicClient, "call">, algorithm: AlgorithmId): Promise<PrecompileStatus> {
  const vectors = (await import("./probe-vectors.json")).default[algorithm];
  const good: SignedTriple = {
    publicKey: fromHex(vectors.publicKey),
    payload: fromHex(vectors.payload),
    signature: fromHex(vectors.signature),
  };
  const bad: SignedTriple = { ...good, payload: good.payload.slice() };
  bad.payload[0]! ^= 1;
  const to = ALGORITHMS[algorithm].precompile;
  let results;
  try {
    results = await Promise.all([good, bad].map((t) => client.call({ to, data: encodePrecompileInput(algorithm, t) })));
  } catch {
    return "unreachable";
  }
  if (results.every((r) => !r.data || r.data === "0x")) return "inactive";
  try {
    const [a, b] = results.map((r) => decodePrecompileOutput(r.data));
    return a === true && b === false ? "active" : "misbehaving";
  } catch {
    return "misbehaving";
  }
}

export interface NetworkStatus {
  reachable: boolean;
  chainId?: number;
  blockNumber?: bigint;
  precompiles?: Record<AlgorithmId, PrecompileStatus>;
}

export async function probeNetwork(client: ReadClient, chain: Chain): Promise<NetworkStatus> {
  let chainId: number, blockNumber: bigint;
  try {
    [chainId, blockNumber] = await Promise.all([client.getChainId(), client.getBlockNumber()]);
  } catch {
    return { reachable: false };
  }
  if (chainId !== chain.id) return { reachable: true, chainId, blockNumber };
  const statuses = await Promise.all(ALGORITHM_IDS.map((id) => probePrecompile(client, id)));
  return {
    reachable: true,
    chainId,
    blockNumber,
    precompiles: { "ML-DSA-65": statuses[0]!, "SLH-DSA-SHA2-128s": statuses[1]! },
  };
}
