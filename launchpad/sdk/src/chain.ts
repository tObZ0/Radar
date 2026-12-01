import { defineChain } from "viem";

/**
 * Kinetiq Elysium mainnet (Arbitrum Nitro L2 settling to HyperEVM).
 * Verified 2026-12-01: eth_chainId on rpc.elysium.kinetiq.xyz returned 0x1863d (99901),
 * web3_clientVersion reports nitro. No official mainnet explorer URL could be confirmed,
 * so the explorer is configured from the environment only.
 */
export const ELYSIUM_CHAIN_ID = 99901;
export const ELYSIUM_RPC_URL = "https://rpc.elysium.kinetiq.xyz";

export function elysiumChain(opts: { rpcUrl?: string; explorerUrl?: string } = {}) {
  return defineChain({
    id: ELYSIUM_CHAIN_ID,
    name: "Elysium",
    nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
    rpcUrls: { default: { http: [opts.rpcUrl ?? ELYSIUM_RPC_URL] } },
    blockExplorers: opts.explorerUrl
      ? { default: { name: "Explorer", url: opts.explorerUrl } }
      : undefined,
    contracts: {
      multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" },
    },
  });
}

/** Canonical contracts observed on Elysium mainnet (eth_getCode != 0x on 2026-12-01). */
export const ELYSIUM_CANONICAL = {
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11",
  create2Deployer: "0x4e59b44847b379578588920cA78FbF26c0B4956C",
  poseidonT3: "0x3333333C0A88F9BE4fd23ed0536F9B6c427e3B93",
  erc5564Announcer: "0x55649E01B5Df198D18D95b5cc5051630cfD45564",
  erc6538Registry: "0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538",
  permit2: "0x000000000022D473030F116dDEE9F6B43aC78BA3",
} as const;
