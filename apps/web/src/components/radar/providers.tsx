"use client";
import "@rainbow-me/rainbowkit/styles.css";
import { useMemo, useState } from "react";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { WagmiProvider, createConfig, http } from "wagmi";
import {
  RainbowKitAuthenticationProvider,
  RainbowKitProvider,
  connectorsForWallets,
  createAuthenticationAdapter,
  darkTheme,
  lightTheme,
  type AuthenticationStatus,
} from "@rainbow-me/rainbowkit";
import { coinbaseWallet, injectedWallet, metaMaskWallet, rabbyWallet, rainbowWallet, walletConnectWallet } from "@rainbow-me/rainbowkit/wallets";
import { createSiweMessage } from "viem/siwe";
import { CHAINS, toViemChain } from "@radar/chains";
import type { Chain } from "viem";
import { api } from "@/lib/client/api";
import { ThemeProvider, useTheme } from "./theme";
import { NetworkProvider } from "./network";

const wcProjectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;
// Chains without a public RPC (e.g. Elysium mainnet until RPC_URL_ELYSIUM is set server-side) are left out of the wallet config.
const viemChains = CHAINS.filter((c) => c.rpcUrls.length > 0).map(toViemChain) as [Chain, ...Chain[]];

// WalletConnect-based wallets need a project id; without it we offer injected/extension wallets + Coinbase.
const connectors = connectorsForWallets(
  wcProjectId
    ? [
        { groupName: "Popular", wallets: [metaMaskWallet, rabbyWallet, coinbaseWallet, rainbowWallet, walletConnectWallet] },
        { groupName: "Other", wallets: [injectedWallet] },
      ]
    : [{ groupName: "Browser wallets", wallets: [injectedWallet, coinbaseWallet] }],
  { appName: "RADAR", projectId: wcProjectId || "radar-no-walletconnect" },
);

export const wagmiConfig = createConfig({
  chains: viemChains,
  connectors,
  transports: Object.fromEntries(viemChains.map((c) => [c.id, http()])),
  ssr: true,
});

export interface Session {
  address: string;
  expiresAt: string;
}

export function useSession() {
  return useQuery({ queryKey: ["session"], queryFn: async () => (await api.get<Session | null>("/api/auth/session")).data, staleTime: 60_000 });
}

function Auth({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const { data, isLoading } = useSession();
  const { resolved } = useTheme();
  const status: AuthenticationStatus = isLoading ? "loading" : data ? "authenticated" : "unauthenticated";
  const adapter = useMemo(
    () =>
      createAuthenticationAdapter({
        getNonce: async () => (await api.post<{ nonce: string }>("/api/auth/nonce")).data.nonce,
        createMessage: ({ nonce, address, chainId }) =>
          createSiweMessage({
            domain: window.location.host,
            address,
            statement: "Sign in to RADAR. This request does not trigger a transaction or cost gas.",
            uri: window.location.origin,
            version: "1",
            chainId,
            nonce,
            issuedAt: new Date(),
            expirationTime: new Date(Date.now() + 10 * 60_000),
          }),
        verify: async ({ message, signature }) => {
          try {
            await api.post("/api/auth/verify", { message, signature });
            await qc.invalidateQueries();
            return true;
          } catch {
            return false;
          }
        },
        signOut: async () => {
          await api.post("/api/auth/logout");
          await qc.invalidateQueries();
        },
      }),
    [qc],
  );
  return (
    <RainbowKitAuthenticationProvider adapter={adapter} status={status}>
      <RainbowKitProvider
        theme={resolved === "dark" ? darkTheme({ accentColor: "#3e9e63", accentColorForeground: "#0c0f0d", borderRadius: "small" }) : lightTheme({ accentColor: "#1f6b3e", borderRadius: "small" })}
        modalSize="compact"
      >
        {children}
      </RainbowKitProvider>
    </RainbowKitAuthenticationProvider>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: (n, e) => {
              const st = (e as unknown as { status?: number }).status;
              return n < 1 && !(st && st < 500);
            },
            refetchOnWindowFocus: false,
            staleTime: 15_000,
          },
        },
      }),
  );
  return (
    <ThemeProvider>
      <NetworkProvider>
        <WagmiProvider config={wagmiConfig}>
          <QueryClientProvider client={qc}>
            <Auth>{children}</Auth>
          </QueryClientProvider>
        </WagmiProvider>
      </NetworkProvider>
    </ThemeProvider>
  );
}
