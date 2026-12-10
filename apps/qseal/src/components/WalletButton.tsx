"use client";
import dynamic from "next/dynamic";

// Rendered client-only: the button's label depends on wallet state that does not exist on the server.
export const WalletButton = dynamic(
  async () => (await import("@solana/wallet-adapter-react-ui")).WalletMultiButton,
  { ssr: false, loading: () => <div className="h-10 w-36 rounded-[10px] border border-line bg-panel-2" /> },
);
