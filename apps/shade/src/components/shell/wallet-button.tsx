"use client";

import { ChevronDown, LogOut, Wallet } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useChainId, useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain } from "wagmi";
import { networks, networkByChainId, primaryNetwork } from "@/config";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/states";
import { CopyButton } from "@/components/ui/copy";
import { shortHex } from "@/lib/format";

export function WalletButton() {
  const { address, status, chainId: walletChainId } = useConnection();
  const connectors = useConnectors();
  const { connect, isPending, error, reset } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: switching } = useSwitchChain();
  const appChainId = useChainId();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (status === "connected") setOpen(false);
  }, [status]);
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menu]);

  const wrongChain = status === "connected" && !networkByChainId(walletChainId);
  // Show EIP-6963 discovered wallets first; hide the generic injected entry when a named one exists.
  const list = connectors.filter((c) => c.type !== "injected" || c.id !== "injected" || connectors.length === 1);

  if (status === "connected" && address) {
    if (wrongChain) {
      return (
        <Button size="sm" variant="secondary" loading={switching} onClick={() => switchChain({ chainId: (networkByChainId(appChainId) ?? primaryNetwork).chain.id })}>
          Switch to {(networkByChainId(appChainId) ?? primaryNetwork).chain.name}
        </Button>
      );
    }
    return (
      <div className="relative" ref={menuRef}>
        <Button size="sm" variant="secondary" onClick={() => setMenu((m) => !m)} aria-expanded={menu}>
          <span className="size-2 rounded-full bg-[conic-gradient(from_120deg,#fff,#777,#ddd,#555,#fff)]" />
          <span className="font-mono">{shortHex(address)}</span>
          <ChevronDown className="size-3.5 text-mist" />
        </Button>
        {menu && (
          <div className="surface-raised absolute right-0 z-40 mt-2 w-72 p-2">
            <div className="px-3 py-2.5">
              <div className="eyebrow">Connected wallet</div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="truncate font-mono text-xs text-silver">{address}</span>
                <CopyButton value={address} compact />
              </div>
            </div>
            {networks.length > 1 && (
              <div className="border-t border-line px-1 py-2">
                {networks.map((n) => (
                  <button
                    key={n.key}
                    onClick={() => switchChain({ chainId: n.chain.id })}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm text-silver hover:bg-white/5"
                  >
                    {n.chain.name}
                    {walletChainId === n.chain.id && <span className="size-1.5 rounded-full bg-ok" />}
                  </button>
                ))}
              </div>
            )}
            <button
              onClick={() => {
                disconnect();
                setMenu(false);
              }}
              className="flex w-full items-center gap-2 rounded-lg border-t border-line px-3 py-2.5 text-sm text-mist hover:text-bone"
            >
              <LogOut className="size-3.5" /> Disconnect
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <Button size="sm" onClick={() => (reset(), setOpen(true))} loading={status === "connecting" || status === "reconnecting"}>
        <Wallet className="size-3.5" /> Connect
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Connect a wallet" description="SHADE never asks for your seed phrase or private key. Your wallet only signs.">
        <div className="grid gap-2">
          {list.length === 0 && (
            <Notice tone="warn" title="No browser wallet detected">
              Install an EVM wallet extension such as Rabby or MetaMask, then reload this page.
            </Notice>
          )}
          {list.map((c) => (
            <button
              key={c.uid}
              disabled={isPending}
              onClick={() => connect({ connector: c, chainId: primaryNetwork.chain.id })}
              className="group flex items-center gap-3 rounded-xl bg-ink px-4 py-3.5 text-left shadow-[inset_0_0_0_1px_rgb(235_235_240/0.07)] transition hover:bg-charcoal disabled:opacity-60"
            >
              {c.icon ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.icon} alt="" className="size-7 rounded-lg" />
              ) : (
                <span className="grid size-7 place-items-center rounded-lg bg-steel">
                  <Wallet className="size-3.5 text-silver" />
                </span>
              )}
              <span className="flex-1 text-sm font-medium">{c.name === "Injected" ? "Browser wallet" : c.name}</span>
              <span className="text-xs text-mist opacity-0 transition group-hover:opacity-100">Connect →</span>
            </button>
          ))}
          {error && (
            <Notice tone="bad" className="mt-2">
              {error.message.split("\n")[0]}
            </Notice>
          )}
        </div>
      </Dialog>
    </>
  );
}
