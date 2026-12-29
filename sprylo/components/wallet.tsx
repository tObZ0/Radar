"use client";
import { useEffect, useId, useRef, useState } from "react";
import { robinhood } from "viem/chains";
import { useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain } from "wagmi";
import { shortAddress } from "@/lib/config";
import { CopyButton } from "./copy-button";
import { Icon } from "./icons";

const friendly = (e: Error | null) => {
  if (!e) return null;
  if (/reject|denied/i.test(e.message)) return "The request was declined in your wallet.";
  if (/already pending/i.test(e.message)) return "Your wallet already has a request open. Check it, then try again.";
  return "Your wallet could not finish that. Open it and try again.";
};

export function WalletButton({ className = "" }: { className?: string }) {
  const { address, chainId, isConnected } = useConnection();
  const connectors = useConnectors();
  const connect = useConnect();
  const disconnect = useDisconnect();
  const switchChain = useSwitchChain();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Wallets exist only in the browser, so wait for mount to match the server's HTML.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const connected = mounted && isConnected && address;
  const wrongChain = connected && chainId !== robinhood.id;
  const named = connectors.filter((c) => c.id !== "injected");
  const wallets = named.length ? named : mounted && "ethereum" in window ? connectors : [];
  const error = friendly(connected ? switchChain.error : connect.error);

  const toRobinhood = () => switchChain.mutate({ chainId: robinhood.id });
  const open = () => { connect.reset(); switchChain.reset(); dialog.current?.showModal(); };

  return (
    <>
      <button type="button" onClick={open} className={`btn btn-light px-4.5 py-2.5 text-[15px] ${wrongChain ? "border-amber-400! bg-amber-50!" : ""} ${className}`}>
        <Icon name="wallet" size={17} />
        {wrongChain ? "Switch network" : connected ? <span className="font-mono text-sm">{shortAddress(address)}</span> : "Connect wallet"}
      </button>
      <dialog ref={dialog} aria-labelledby={titleId} onClick={(e) => e.target === dialog.current && dialog.current.close()}
        className="w-[min(400px,calc(100vw-32px))] rounded-[26px] border border-line bg-white p-0 text-ink shadow-card backdrop:bg-ink/40">
        <div className="flex flex-col gap-4 p-6">
          <div className="flex items-center justify-between">
            <h2 id={titleId} className="text-lg font-semibold">{connected ? "Your wallet" : "Connect a wallet"}</h2>
            <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="rounded-lg p-1.5 hover:bg-mist"><Icon name="close" /></button>
          </div>
          {connected ? (
            <>
              <div className="flex items-center justify-between rounded-2xl border border-line px-4 py-3">
                <span className="font-mono text-sm">{shortAddress(address)}</span>
                <CopyButton text={address} label="Copy your address" />
              </div>
              <p className="text-sm text-body">{wrongChain ? "This wallet is on another network. Pons launches happen on Robinhood Chain." : "Connected to Robinhood Chain."}</p>
              {wrongChain && <button type="button" onClick={toRobinhood} disabled={switchChain.isPending} className="btn btn-lime px-4 py-3">{switchChain.isPending ? "Check your wallet…" : "Switch to Robinhood Chain"}</button>}
              <button type="button" onClick={() => { disconnect.mutate({}); dialog.current?.close(); }} className="btn btn-light px-4 py-3">Disconnect</button>
            </>
          ) : wallets.length ? (
            <>
              <p className="text-sm text-body">You need a wallet to list a token you launched. Browsing, chatting and designing work without one.</p>
              {wallets.map((c) => (
                <button key={c.uid} type="button" disabled={connect.isPending} className="flex items-center gap-3 rounded-2xl border border-line px-4 py-3 text-left font-semibold hover:border-violet disabled:opacity-60"
                  onClick={() => connect.mutate({ connector: c }, { onSuccess: (r) => { if (r.chainId !== robinhood.id) toRobinhood(); else dialog.current?.close(); } })}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {c.icon ? <img src={c.icon.trim()} alt="" className="size-7 rounded-lg" /> : <Icon name="wallet" />}
                  {c.id === "injected" ? "Browser wallet" : c.name}
                </button>
              ))}
              {connect.isPending && <p role="status" className="text-sm text-muted">Check your wallet to continue.</p>}
            </>
          ) : (
            <p className="text-sm leading-6 text-body">No wallet was found in this browser. Install an EVM wallet extension, or open Sprylo in your wallet app&apos;s own browser on a phone. You only need one to list a token you launched.</p>
          )}
          {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
        </div>
      </dialog>
    </>
  );
}
