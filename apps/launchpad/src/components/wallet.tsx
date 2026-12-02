"use client";
import { useEffect, useRef, useState } from "react";
import { useAccount, useBalance, useChainId, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { formatUnits } from "viem";
import { Check, ChevronDown, Copy, ExternalLink, LogOut, Wallet, AlertTriangle, Globe } from "lucide-react";
import { Button, Modal, Badge } from "./ui";
import { useToast } from "./toast";
import { cn, fmt, short } from "@/lib/format";
import { LAUNCH_CHAIN, NETWORK_OPTIONS, SUPPORTED_CHAINS, explorerAddr } from "@/lib/chains";
import { errMsg } from "@/lib/tx";

function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
}

export function WalletButton() {
  const mounted = useMounted();
  const { address, isConnected, chain } = useAccount();
  const [open, setOpen] = useState(false);
  const { data: bal } = useBalance({ address, query: { enabled: Boolean(address && chain) } });
  if (!mounted) return <Button variant="primary" size="md" disabled><span className="hidden sm:inline">Connect Wallet</span><span className="sm:hidden">Connect</span></Button>;
  if (!isConnected) return (<><Button variant="primary" onClick={() => setOpen(true)}><Wallet className="size-4" /><span className="hidden sm:inline">Connect Wallet</span><span className="sm:hidden">Connect</span></Button><ConnectModal open={open} onClose={() => setOpen(false)} /></>);
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 pl-2 pr-3 text-sm transition-colors hover:border-line-strong">
        <span className="size-5 rounded-full" style={{ background: `conic-gradient(from 90deg, hsl(${parseInt(address!.slice(2, 5), 16) % 360} 70% 55%), #c5f04a, hsl(${parseInt(address!.slice(5, 8), 16) % 360} 60% 40%))` }} />
        {bal && <span className="num hidden text-muted lg:inline">{fmt(Number(formatUnits(bal.value, bal.decimals)), 3)} {bal.symbol}</span>}
        <span className="num font-medium">{short(address)}</span>
      </button>
      <AccountModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function ConnectModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { connectors, connectAsync, isPending, variables } = useConnect();
  const toast = useToast();
  const list = connectors.filter((c, i, a) => a.findIndex((x) => x.name === c.name) === i);
  const hasInjected = typeof window !== "undefined" && Boolean((window as unknown as { ethereum?: unknown }).ethereum);
  return (
    <Modal open={open} onClose={onClose} title="Connect a wallet">
      <div className="space-y-2">
        {list.map((c) => {
          const pending = isPending && variables?.connector && "id" in variables.connector && variables.connector.id === c.id;
          const unavailable = c.type === "injected" && c.id === "injected" && !hasInjected;
          return (
            <button key={c.uid} disabled={unavailable || isPending}
              onClick={async () => {
                try {
                  await connectAsync({ connector: c, chainId: LAUNCH_CHAIN.id });
                  toast.push({ kind: "success", title: "Wallet connected", body: c.name });
                  onClose();
                } catch (e) {
                  toast.push({ kind: "error", title: "Connection failed", body: errMsg(e) });
                }
              }}
              className="flex w-full items-center gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3 text-left transition-colors hover:border-lime/40 disabled:opacity-50 disabled:hover:border-line">
              {c.icon ? <img src={c.icon} alt="" className="size-7 rounded-md" /> : <span className="grid size-7 place-items-center rounded-md bg-surface-3"><Wallet className="size-4 text-muted" /></span>}
              <div className="flex-1">
                <div className="text-sm font-medium">{c.id === "injected" ? "Browser wallet" : c.name}</div>
                <div className="text-xs text-muted">{unavailable ? "No browser wallet detected" : c.type === "walletConnect" ? "Scan with a mobile wallet" : "Detected in this browser"}</div>
              </div>
              {pending && <span className="size-4 animate-spin rounded-full border-2 border-muted border-t-transparent" />}
            </button>
          );
        })}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-faint">
        Connecting will request {LAUNCH_CHAIN.name} (chain {LAUNCH_CHAIN.id}). The launchpad never asks for your seed phrase and only requests signatures for transactions you initiate.
      </p>
    </Modal>
  );
}

function AccountModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { address, chain, connector } = useAccount();
  const { disconnect } = useDisconnect();
  const [copied, setCopied] = useState(false);
  const link = explorerAddr(address ?? "");
  return (
    <Modal open={open} onClose={onClose} title="Account">
      <div className="rounded-xl border border-line bg-bg p-4">
        <div className="text-xs text-muted">Connected with {connector?.name}</div>
        <div className="num mt-1 break-all text-sm">{address}</div>
        <div className="mt-3 flex gap-2">
          <Button size="sm" onClick={() => { navigator.clipboard.writeText(address ?? ""); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}{copied ? "Copied" : "Copy"}
          </Button>
          {link && <a href={link} target="_blank" rel="noreferrer"><Button size="sm"><ExternalLink className="size-3.5" />Explorer</Button></a>}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between rounded-xl border border-line px-4 py-3 text-sm">
        <span className="text-muted">Network</span>
        {chain ? <span>{chain.name}</span> : <Badge tone="danger">Unsupported network</Badge>}
      </div>
      <Button variant="danger" className="mt-4 w-full" onClick={() => { disconnect(); onClose(); }}><LogOut className="size-4" />Disconnect</Button>
    </Modal>
  );
}

export function NetworkSelect() {
  const mounted = useMounted();
  const { isConnected, chain } = useAccount();
  const chainId = useChainId();
  const { switchChainAsync, isPending } = useSwitchChain();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const wrong = mounted && isConnected && !chain;
  const current = NETWORK_OPTIONS.find((n) => n.id === (isConnected ? chain?.id : chainId));
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)}
        className={cn("flex h-9 items-center gap-2 rounded-lg border px-2.5 text-sm transition-colors sm:px-3", wrong ? "border-danger/40 bg-danger/10 text-danger" : "border-line bg-surface-2 hover:border-line-strong")}>
        {wrong ? <AlertTriangle className="size-4" /> : <span className={cn("size-2 rounded-full", current?.id === LAUNCH_CHAIN.id ? "bg-lime" : "bg-info")} />}
        <span className="hidden sm:inline">{!mounted ? "Network" : wrong ? "Wrong network" : current?.name ?? "Network"}</span>
        <ChevronDown className="size-3.5 text-muted" />
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-40 w-64 animate-fade rounded-xl border border-line bg-surface-2 p-1.5 shadow-2xl">
          {NETWORK_OPTIONS.map((n) => (
            <button key={n.name} disabled={!n.enabled || isPending}
              onClick={async () => {
                if (!isConnected) { toast.push({ kind: "info", title: "Connect a wallet to switch networks" }); return; }
                try {
                  await switchChainAsync({ chainId: n.id as (typeof SUPPORTED_CHAINS)[number]["id"] });
                  toast.push({ kind: "success", title: `Switched to ${n.name}` });
                  setOpen(false);
                } catch (e) { toast.push({ kind: "error", title: "Network switch failed", body: errMsg(e) }); }
              }}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent">
              <Globe className="size-4 text-muted" />
              <div className="flex-1"><div>{n.name}</div><div className="text-xs text-faint">{n.note}</div></div>
              {mounted && chain?.id === n.id && <Check className="size-4 text-lime" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Inline guard used by transactional panels: connect → switch → children. */
export function useWalletGate() {
  const { isConnected, chain } = useAccount();
  const onLaunchChain = chain?.id === LAUNCH_CHAIN.id;
  return { isConnected, onLaunchChain, ready: isConnected && onLaunchChain };
}

export function GateButton({ children, className, size = "lg" }: { children: React.ReactNode; className?: string; size?: "md" | "lg" }) {
  const mounted = useMounted();
  const { isConnected, onLaunchChain } = useWalletGate();
  const { switchChainAsync, isPending } = useSwitchChain();
  const [open, setOpen] = useState(false);
  const toast = useToast();
  if (!mounted) return <Button size={size} className={className} disabled>Loading…</Button>;
  if (!isConnected) return (<><Button variant="primary" size={size} className={className} onClick={() => setOpen(true)}><Wallet className="size-4" />Connect Wallet</Button><ConnectModal open={open} onClose={() => setOpen(false)} /></>);
  if (!onLaunchChain) return (
    <Button variant="primary" size={size} className={className} loading={isPending}
      onClick={() => switchChainAsync({ chainId: LAUNCH_CHAIN.id }).catch((e) => toast.push({ kind: "error", title: "Network switch failed", body: errMsg(e) }))}>
      Switch to {LAUNCH_CHAIN.name}
    </Button>
  );
  return <>{children}</>;
}
