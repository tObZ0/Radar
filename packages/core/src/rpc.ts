import { createPublicClient, fallback, http, type PublicClient } from "viem";
import { getChain, toViemChain, type ChainConfig } from "@radar/chains";
import { ProviderError } from "./errors";

const clients = new Map<string, PublicClient>();

export interface RpcOptions {
  timeoutMs?: number;
  retryCount?: number;
}

/**
 * Public client with fallback across configured RPCs, request timeouts,
 * retries with backoff, and JSON-RPC batching. Multicall is only enabled when
 * a Multicall3 deployment is registered for the chain.
 */
export function getClient(chain: ChainConfig, opts: RpcOptions = {}): PublicClient {
  const key = `${chain.id}:${chain.rpcUrls.join(",")}:${opts.timeoutMs ?? ""}`;
  const hit = clients.get(key);
  if (hit) return hit;
  const transports = chain.rpcUrls.map((url) =>
    http(url, {
      timeout: opts.timeoutMs ?? 10_000,
      retryCount: opts.retryCount ?? 2,
      retryDelay: 300,
      batch: { batchSize: 20, wait: 16 },
    }),
  );
  if (!transports.length) throw new ProviderError("PROVIDER_NOT_CONFIGURED", `No RPC configured for ${chain.name}`);
  const client = createPublicClient({
    chain: toViemChain(chain),
    transport: transports.length > 1 ? fallback(transports, { rank: false }) : transports[0]!,
    batch: chain.multicall3 ? { multicall: { wait: 16 } } : undefined,
  }) as PublicClient;
  clients.set(key, client);
  return client;
}

export function clientFor(slug: string): { chain: ChainConfig; client: PublicClient } {
  const chain = getChain(slug);
  if (!chain) throw new ProviderError("UNSUPPORTED", `Unsupported chain ${slug}`);
  return { chain, client: getClient(chain) };
}

export interface RpcHealth {
  chainId: number;
  ok: boolean;
  latencyMs: number;
  blockNumber?: string;
  blockTimestamp?: number;
  error?: string;
}

export async function checkRpcHealth(chain: ChainConfig): Promise<RpcHealth> {
  const started = Date.now();
  try {
    const client = getClient(chain, { timeoutMs: 6_000, retryCount: 0 });
    const [chainId, block] = await Promise.all([client.getChainId(), client.getBlock({ blockTag: "latest" })]);
    if (chainId !== chain.id) {
      return { chainId: chain.id, ok: false, latencyMs: Date.now() - started, error: `RPC returned chain id ${chainId}` };
    }
    return {
      chainId: chain.id,
      ok: true,
      latencyMs: Date.now() - started,
      blockNumber: block.number.toString(),
      blockTimestamp: Number(block.timestamp),
    };
  } catch (e) {
    return { chainId: chain.id, ok: false, latencyMs: Date.now() - started, error: (e as Error).message.split("\n")[0] };
  }
}
