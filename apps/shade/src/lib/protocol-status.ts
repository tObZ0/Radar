import type { Hex } from "viem";
import { CANONICAL_FINGERPRINTS, checkRuntimeCode, type ContractCheck } from "@shade/stealth";
import type { ShadeNetwork } from "@/config/networks";

export type ContractStatus = ContractCheck | { status: "unconfigured" } | { status: "error"; message: string };

export interface ProtocolStatus {
  chainId: number;
  rpcChainId?: number;
  rpcOk: boolean;
  rpcError?: string;
  headBlock?: bigint;
  announcer: ContractStatus;
  registry: ContractStatus;
  /** Sending privately and scanning need a verified announcer. */
  canAnnounce: boolean;
  /** Publishing / resolving identities needs a verified registry. */
  canUseRegistry: boolean;
}

/** The only RPC surface protocol verification needs (satisfied by viem's PublicClient). */
export interface CodeReader {
  getChainId(): Promise<number>;
  getBlockNumber(): Promise<bigint>;
  getCode(args: { address: `0x${string}` }): Promise<Hex | undefined>;
}

async function checkContract(client: CodeReader, address: `0x${string}` | undefined, expected: Hex): Promise<ContractStatus> {
  if (!address) return { status: "unconfigured" };
  try {
    return checkRuntimeCode(await client.getCode({ address }), expected);
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Verify, against the live RPC, that the configured network is the chain it claims to be
 * and that the announcer and registry addresses hold the canonical ERC-5564 / ERC-6538 code.
 * Features are enabled only from the result of this check, never from configuration alone.
 */
export async function verifyProtocol(network: ShadeNetwork, client: CodeReader): Promise<ProtocolStatus> {
  const base = { chainId: network.chain.id };
  let rpcChainId: number;
  let headBlock: bigint;
  try {
    [rpcChainId, headBlock] = await Promise.all([client.getChainId(), client.getBlockNumber()]);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const err: ContractStatus = { status: "error", message: "RPC unreachable" };
    return { ...base, rpcOk: false, rpcError: message, announcer: err, registry: err, canAnnounce: false, canUseRegistry: false };
  }
  if (rpcChainId !== network.chain.id) {
    const err: ContractStatus = { status: "error", message: `RPC reports chain ${rpcChainId}` };
    return {
      ...base,
      rpcChainId,
      headBlock,
      rpcOk: false,
      rpcError: `RPC chain id ${rpcChainId} does not match configured ${network.chain.id}`,
      announcer: err,
      registry: err,
      canAnnounce: false,
      canUseRegistry: false,
    };
  }
  const [announcer, registry] = await Promise.all([
    checkContract(client, network.announcer?.address, CANONICAL_FINGERPRINTS.announcer),
    checkContract(client, network.registry?.address, CANONICAL_FINGERPRINTS.registry),
  ]);
  return {
    ...base,
    rpcChainId,
    headBlock,
    rpcOk: true,
    announcer,
    registry,
    canAnnounce: announcer.status === "verified",
    canUseRegistry: registry.status === "verified",
  };
}
