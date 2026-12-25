"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { createConfig, http, injected, WagmiProvider } from "wagmi";
import { robinhood } from "viem/chains";

// Browser wallets are also discovered automatically through EIP-6963.
const config = createConfig({ chains: [robinhood], connectors: [injected()], transports: { [robinhood.id]: http() }, ssr: true });

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient());
  return <WagmiProvider config={config}><QueryClientProvider client={client}>{children}</QueryClientProvider></WagmiProvider>;
}
