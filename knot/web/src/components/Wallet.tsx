import type { ReactNode } from "react";
import { useAccount, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { chain } from "../config";
import { errorMessage } from "../lib/errors";
import { Hex } from "./common";

function ConnectButtons() {
  const { connectors, connect, isPending, error } = useConnect();
  // Wallets that announce themselves (EIP-6963) replace the generic "Injected" entry.
  const named = connectors.filter((c) => c.id !== "injected");
  const hasInjected = typeof window !== "undefined" && "ethereum" in window;
  const list = named.length ? named : hasInjected ? connectors : [];
  if (!list.length) return <span>No browser wallet found. Install an EVM wallet to connect.</span>;
  return (
    <span className="row">
      {list.map((c) => (
        <button key={c.uid} type="button" disabled={isPending} onClick={() => connect({ connector: c, chainId: chain.id })}>
          {c.id === "injected" ? "Connect wallet" : `Connect ${c.name}`}
        </button>
      ))}
      {error && <span role="alert">{errorMessage(error)}</span>}
    </span>
  );
}

function SwitchButton() {
  const { switchChain, isPending, error } = useSwitchChain();
  return (
    <span className="row">
      <button type="button" disabled={isPending} onClick={() => switchChain({ chainId: chain.id })}>
        Switch to {chain.name}
      </button>
      {error && <span role="alert">{errorMessage(error)}</span>}
    </span>
  );
}

export function WalletBar() {
  const { address, isConnected, chainId } = useAccount();
  const { disconnect } = useDisconnect();
  if (!isConnected || !address) return <ConnectButtons />;
  return (
    <span className="row">
      {chainId === chain.id ? <span>{chain.name}</span> : <SwitchButton />}
      <Hex kind="address" value={address} />
      <button type="button" onClick={() => disconnect()}>Disconnect</button>
    </span>
  );
}

/** Renders its children only when a wallet is connected to the right chain. */
export function RequireWallet({ children }: { children: ReactNode }) {
  const { isConnected, chainId } = useAccount();
  if (!isConnected) return <ConnectButtons />;
  if (chainId !== chain.id) return <SwitchButton />;
  return children;
}
