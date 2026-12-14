"use client";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import type { ReactNode } from "react";
import { RPC_URL } from "@/lib/config";

// Wallets that follow the Wallet Standard (Phantom, Solflare, Backpack, …) are detected automatically.
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ConnectionProvider endpoint={RPC_URL} config={{ commitment: "confirmed" }}>
      <WalletProvider wallets={[]} autoConnect>{children}</WalletProvider>
    </ConnectionProvider>
  );
}
