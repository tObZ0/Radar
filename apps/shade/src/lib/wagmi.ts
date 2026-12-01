import { createConfig, http, injected, type Config } from "wagmi";
import type { Chain } from "viem";
import { networks } from "@/config";

const chains = networks.map((n) => n.chain) as [Chain, ...Chain[]];

/**
 * wagmi configuration. Wallets are discovered through EIP-6963 (multiInjectedProviderDiscovery,
 * on by default) plus a generic injected fallback; no third-party wallet SDK is bundled.
 */
export const wagmiConfig: Config = createConfig({
  chains,
  connectors: [injected({ shimDisconnect: true })],
  transports: Object.fromEntries(networks.map((n) => [n.chain.id, http(n.chain.rpcUrls.default.http[0], { batch: true, retryCount: 2, timeout: 20_000 })])),
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
