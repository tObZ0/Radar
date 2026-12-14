"use client";
import { WalletReadyState, type WalletName } from "@solana/wallet-adapter-base";
import { useWallet } from "@solana/wallet-adapter-react";
import { useEffect, useState } from "react";

const short = (s: string) => `${s.slice(0, 4)}…${s.slice(-4)}`;

const GET = [
  { name: "Phantom", url: "https://phantom.com/download" },
  { name: "Solflare", url: "https://solflare.com/download" },
  { name: "Backpack", url: "https://backpack.app/download" },
];

export function WalletButton({ label = "Connect wallet", className = "" }: { label?: string; className?: string }) {
  const { wallets, wallet, publicKey, connected, connecting, select, connect, disconnect } = useWallet();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<WalletName | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (pending && wallet?.adapter.name === pending && !connected && !connecting) {
      connect().then(() => setOpen(false)).catch((e) => setError(e?.message || "The wallet didn't connect.")).finally(() => setPending(null));
    }
  }, [pending, wallet, connected, connecting, connect]);

  const usable = wallets.filter((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable);

  if (connected && publicKey) {
    return (
      <button type="button" onClick={() => disconnect()} title="Disconnect"
        className={`group inline-flex items-center gap-2 rounded-full border border-line-strong px-4 py-2 text-sm text-muted hover:text-ink ${className}`}>
        {wallet?.adapter.icon && <img src={wallet.adapter.icon} alt="" className="size-4" />}
        <span className="font-mono">{short(publicKey.toBase58())}</span>
        <span className="hidden text-faint group-hover:inline">· disconnect</span>
      </button>
    );
  }
  return (
    <>
      <button type="button" onClick={() => { setError(null); setOpen(true); }}
        className={`inline-flex items-center justify-center rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-night hover:bg-white ${className}`}>
        {connecting ? "Connecting…" : label}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onClick={() => setOpen(false)}>
          <div className="rise w-full max-w-sm rounded-2xl border border-line bg-night-2 p-6" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Choose a wallet">
            <div className="eyebrow">Connect a Solana wallet</div>
            <p className="mt-2 text-sm text-muted">Sealpay never sees your keys. Your wallet asks you to approve each payment.</p>
            <div className="mt-5 space-y-2">
              {usable.map((w) => (
                <button key={w.adapter.name} type="button" onClick={() => { setError(null); select(w.adapter.name); setPending(w.adapter.name); }}
                  className="flex w-full items-center gap-3 rounded-xl border border-line px-4 py-3 text-left hover:border-brass/60 hover:bg-night-3">
                  <img src={w.adapter.icon} alt="" className="size-6" />
                  <span>{w.adapter.name}</span>
                  {pending === w.adapter.name && <span className="ml-auto text-xs text-faint">Check your wallet…</span>}
                </button>
              ))}
              {usable.length === 0 && (
                <div className="rounded-xl border border-line p-4 text-sm text-muted">
                  No Solana wallet found in this browser. Install one, then come back:
                  <div className="mt-3 flex gap-3">{GET.map((g) => <a key={g.name} href={g.url} target="_blank" rel="noreferrer noopener" className="text-brass hover:underline">{g.name}</a>)}</div>
                </div>
              )}
            </div>
            {error && <p className="mt-4 text-sm text-wax-hi">{error}</p>}
          </div>
        </div>
      )}
    </>
  );
}
