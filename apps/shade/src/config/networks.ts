import { defineChain, type Address, type Chain } from "viem";
import { kinetiqElysium, kinetiqElysiumTestnet } from "viem/chains";
import { VERIFIED_DEPLOYMENTS } from "@shade/stealth";
import type { PublicEnv } from "./env";

export interface ProtocolContract {
  address: Address;
  /** First block to scan from. 0 when unknown (scanner will start at genesis). */
  startBlock: bigint;
  /** Where the address came from, shown in Settings → Network. */
  source: "verified" | "env";
}

export interface ShadeNetwork {
  key: "elysium" | "elysium-testnet" | "local";
  chain: Chain;
  testnet: boolean;
  explorerUrl?: string;
  announcer?: ProtocolContract;
  registry?: ProtocolContract;
}

function contract(
  chainId: number,
  kind: "announcer" | "registry",
  envAddress: Address | undefined,
  envStart: bigint | undefined,
): ProtocolContract | undefined {
  if (envAddress) return { address: envAddress, startBlock: envStart ?? 0n, source: "env" };
  const verified = VERIFIED_DEPLOYMENTS[chainId]?.[kind];
  return verified ? { ...verified, source: "verified" } : undefined;
}

function withOverrides(base: Chain, rpc: string | undefined, explorer: string | undefined): Chain {
  return {
    ...base,
    rpcUrls: rpc ? { default: { http: [rpc] } } : base.rpcUrls,
    blockExplorers: explorer
      ? { default: { name: base.blockExplorers?.default.name ?? "Explorer", url: explorer } }
      : base.blockExplorers,
  };
}

/**
 * Build the list of networks SHADE can operate on.
 * Mainnet is always present; the testnet when NEXT_PUBLIC_ENABLE_TESTNET is set; a local
 * development chain when NEXT_PUBLIC_LOCAL_RPC_URL is set. No address is ever invented:
 * contracts come from env or from @shade/stealth's verified deployment table, else undefined.
 */
export function buildNetworks(env: PublicEnv): ShadeNetwork[] {
  const networks: ShadeNetwork[] = [];

  const main = withOverrides(kinetiqElysium, env.NEXT_PUBLIC_ELYSIUM_RPC_URL, env.NEXT_PUBLIC_ELYSIUM_EXPLORER_URL);
  networks.push({
    key: "elysium",
    chain: main,
    testnet: false,
    explorerUrl: main.blockExplorers?.default.url,
    announcer: contract(main.id, "announcer", env.NEXT_PUBLIC_ELYSIUM_ANNOUNCER_ADDRESS, env.NEXT_PUBLIC_ELYSIUM_ANNOUNCER_START_BLOCK),
    registry: contract(main.id, "registry", env.NEXT_PUBLIC_ELYSIUM_REGISTRY_ADDRESS, env.NEXT_PUBLIC_ELYSIUM_REGISTRY_START_BLOCK),
  });

  if (env.NEXT_PUBLIC_ENABLE_TESTNET) {
    const test = withOverrides(
      kinetiqElysiumTestnet,
      env.NEXT_PUBLIC_ELYSIUM_TESTNET_RPC_URL,
      env.NEXT_PUBLIC_ELYSIUM_TESTNET_EXPLORER_URL,
    );
    networks.push({
      key: "elysium-testnet",
      chain: test,
      testnet: true,
      explorerUrl: test.blockExplorers?.default.url,
      announcer: contract(test.id, "announcer", env.NEXT_PUBLIC_ELYSIUM_TESTNET_ANNOUNCER_ADDRESS, env.NEXT_PUBLIC_ELYSIUM_TESTNET_ANNOUNCER_START_BLOCK),
      registry: contract(test.id, "registry", env.NEXT_PUBLIC_ELYSIUM_TESTNET_REGISTRY_ADDRESS, env.NEXT_PUBLIC_ELYSIUM_TESTNET_REGISTRY_START_BLOCK),
    });
  }

  if (env.NEXT_PUBLIC_LOCAL_RPC_URL) {
    const id = env.NEXT_PUBLIC_LOCAL_CHAIN_ID ?? 31337;
    const local = defineChain({
      id,
      name: "Local development",
      nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
      rpcUrls: { default: { http: [env.NEXT_PUBLIC_LOCAL_RPC_URL] } },
      testnet: true,
    });
    networks.push({
      key: "local",
      chain: local,
      testnet: true,
      announcer: contract(id, "announcer", env.NEXT_PUBLIC_LOCAL_ANNOUNCER_ADDRESS, 0n),
      registry: contract(id, "registry", env.NEXT_PUBLIC_LOCAL_REGISTRY_ADDRESS, 0n),
    });
  }

  const ids = new Set<number>();
  for (const n of networks) {
    if (ids.has(n.chain.id)) throw new Error(`Invalid SHADE configuration: duplicate chain id ${n.chain.id}`);
    ids.add(n.chain.id);
  }
  return networks;
}

export function defaultNetwork(networks: ShadeNetwork[], env: PublicEnv): ShadeNetwork {
  const wanted = env.NEXT_PUBLIC_DEFAULT_CHAIN_ID;
  if (wanted === undefined) return networks[0]!;
  const found = networks.find((n) => n.chain.id === wanted);
  if (!found) {
    throw new Error(
      `Invalid SHADE configuration: NEXT_PUBLIC_DEFAULT_CHAIN_ID=${wanted} is not an enabled network (${networks
        .map((n) => n.chain.id)
        .join(", ")})`,
    );
  }
  return found;
}
