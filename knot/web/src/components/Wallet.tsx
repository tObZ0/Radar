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
  if (!list.length) {
    return (
      <details className="drop">
        <summary className="button">Connect wallet</summary>
        <div><p>No wallet was found in this browser. Install an EVM wallet extension, or open this site inside your wallet's app.</p></div>
      </details>
    );
  }
  const button = (c: (typeof list)[number], label: string) => (
    <button key={c.uid} type="button" className="button" disabled={isPending} onClick={() => connect({ connector: c, chainId: chain.id })}>{label}</button>
  );
  return (
    <span className="row">
      {list.length === 1 ? button(list[0], "Connect wallet") : (
        <details className="drop">
          <summary className="button">Connect wallet</summary>
          <div>{list.map((c) => button(c, c.name))}</div>
        </details>
      )}
      {error && <span role="alert">{errorMessage(error)}</span>}
    </span>
  );
}

function SwitchButton() {
  const { switchChain, isPending, error } = useSwitchChain();
  return (
    <span className="row">
      <button type="button" className="button" disabled={isPending} onClick={() => switchChain({ chainId: chain.id })}>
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
    <span className="row wallet">
      {chainId === chain.id ? <span className="pill pill-live">{chain.name}</span> : <SwitchButton />}
      <Hex kind="address" value={address} />
      <button type="button" onClick={() => disconnect()}>Disconnect</button>
    </span>
  );
}

/** Renders its children only when a wallet is connected to the right chain. */
export function RequireWallet({ children, message }: { children: ReactNode; message?: string }) {
  const { isConnected, chainId } = useAccount();
  if (!isConnected) return message ? <div className="notice"><p>{message}</p><ConnectButtons /></div> : <ConnectButtons />;
  if (chainId !== chain.id) return <SwitchButton />;
  return children;
}
