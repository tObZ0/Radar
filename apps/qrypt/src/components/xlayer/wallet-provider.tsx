"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { createConfig, fallback, http, WagmiProvider } from "wagmi";
import { TESTNET_RPC_URLS, xlayerTestnet } from "@/lib/xlayer/chains";

// Wallets announce themselves (EIP-6963), so no wallet SDK or third-party relay is loaded.
const config = createConfig({
  chains: [xlayerTestnet],
  ssr: true,
  transports: { [xlayerTestnet.id]: fallback(TESTNET_RPC_URLS.map((url) => http(url))) },
});

export function WalletProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}
