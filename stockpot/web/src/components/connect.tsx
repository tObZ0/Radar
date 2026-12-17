"use client";

import { useAccount, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { chain } from "@/lib/config";
import { short } from "@/lib/format";

export function ConnectButton() {
  const { address, chainId, isConnected } = useAccount();
  const { connect, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();

  if (isConnected && address) {
    if (chainId !== chain.id) {
      return (
        <button onClick={() => switchChain({ chainId: chain.id })} className="rounded-full bg-down px-4 py-2 text-sm font-semibold text-white">
          Switch to {chain.name}
        </button>
      );
    }
    return (
      <button onClick={() => disconnect()} title="Disconnect" className="rounded-full border border-line bg-card px-4 py-2 font-mono text-sm">
        {short(address)}
      </button>
    );
  }
  const injected = connectors[0];
  return (
    <button
      disabled={!injected || isPending}
      onClick={() => injected && connect({ connector: injected, chainId: chain.id })}
      className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper disabled:opacity-50"
    >
      {isPending ? "Connecting…" : "Connect wallet"}
    </button>
  );
}
