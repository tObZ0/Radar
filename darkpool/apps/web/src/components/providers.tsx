"use client";
import "@rainbow-me/rainbowkit/styles.css";
import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider, createConfig, http } from "wagmi";
import { RainbowKitProvider, connectorsForWallets, darkTheme } from "@rainbow-me/rainbowkit";
import { injectedWallet, metaMaskWallet, rabbyWallet, walletConnectWallet } from "@rainbow-me/rainbowkit/wallets";
import type { Chain } from "viem";
import { elysium, elysiumTestnet, localDev } from "@darkpool/chain";
import { env } from "@/lib/env";
import { PrivateSessionProvider } from "@/lib/session";
import { OrdersProvider } from "@/lib/orders";

const chains = (env.enableLocal ? [elysium, elysiumTestnet, localDev] : [elysium, elysiumTestnet]) as [Chain, ...Chain[]];

// WalletConnect needs a project id. Without one, browser-extension wallets (MetaMask, Rabby, any injected) are offered.
const connectors = connectorsForWallets(
  env.wcProjectId
    ? [{ groupName: "Wallets", wallets: [metaMaskWallet, rabbyWallet, walletConnectWallet, injectedWallet] }]
    : [{ groupName: "Browser wallets", wallets: [metaMaskWallet, rabbyWallet, injectedWallet] }],
  { appName: "DARKPOOL", projectId: env.wcProjectId || "darkpool-no-walletconnect" },
);

export const wagmiConfig = createConfig({
  chains,
  connectors,
  transports: Object.fromEntries(chains.map((c) => [c.id, http()])),
  ssr: true,
});

export function Providers({ children }: { children: React.ReactNode }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, staleTime: 10_000, retry: 1 } } }));
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={qc}>
        <RainbowKitProvider
          theme={darkTheme({ accentColor: "#8f7cf2", accentColorForeground: "#0a0a0d", borderRadius: "small", overlayBlur: "small" })}
          modalSize="compact"
          initialChain={elysium}
        >
          <PrivateSessionProvider>
            <OrdersProvider>{children}</OrdersProvider>
          </PrivateSessionProvider>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
