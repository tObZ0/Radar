"use client";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useConnect, useConnectors, useSwitchChain } from "wagmi";
import { APP_NAME } from "@/lib/brand";
import { ago, short } from "@/lib/format";
import { api, errorText, useAccountCtx, useConfig, useNotifications, useToast } from "./providers";
import { Dialog } from "./ui";

const NAV = [["/discover", "Discover"], ["/leaderboards", "Leaderboards"], ["/portfolio", "Portfolio"], ["/rewards", "Rewards"], ["/creator", "Creator"], ["/watchlist", "Watchlist"]] as const;

const QUICK = [["/discover", "Discover", "M9 2l7 7-7 7-7-7zM5.500 5.500l7 7M12.500 5.500l-7 7"], ["/create", "Create", "M9 3v12M3 9h12"], ["/portfolio", "Portfolio", "M2.500 5.500h13v9h-13zM6 5.500v-2h6v2"], ["/watchlist", "Watchlist", "M5 2.500h8v13l-4-3-4 3z"]] as const;

/** Sends a search to the Discover page. */
function HeaderSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  return <form role="search" className="hidden xl:block" onSubmit={(e) => { e.preventDefault(); if (q.trim()) router.push(`/discover?q=${encodeURIComponent(q.trim())}`); }}><input type="search" aria-label="Find a project" className="field !min-h-[34px] !py-1 !w-52 text-[14px]" maxLength={80} placeholder="Find a project" value={q} onChange={(e) => setQ(e.target.value)} /></form>;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const cfg = useConfig();
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [path]);
  const links = NAV.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className={`py-2 lg:py-0 lg:h-16 flex items-center text-[14px] font-medium lg:border-b-2 ${path === href ? "text-ink lg:border-plum" : "text-soft hover:text-ink lg:border-transparent"}`}>{label}</Link>);
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-surface focus:p-3">Skip to content</a>
      <div className={cfg.mode === "demo" ? "bg-plum-tint" : "bg-sunken"} data-testid="mode-banner">
        <p className="mx-auto max-w-[1320px] px-4 sm:px-6 py-1.5 text-[13px]">
          {cfg.mode === "demo" ? <><strong>Demo mode.</strong> Projects, prices and volumes are example data. Nothing here is on-chain or a real market price.</> : <><strong>{cfg.chainName}.</strong> Test network. Tokens here have no real value.</>}
        </p>
      </div>
      <header className="sticky top-0 z-40 bg-void border-b border-line">
        <div className="mx-auto max-w-[1320px] px-4 sm:px-6 h-16 flex items-center gap-4 xl:gap-6">
          <Link href="/" className="flex items-center gap-2.5 font-bold text-[19px] tracking-tight">
            <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden><path d="M16 3 29 16 16 29 3 16ZM9.500 9.500l13 13M22.500 9.500l-13 13" fill="none" stroke="#f3a1c3" strokeWidth="2.6" /></svg>{APP_NAME}
          </Link>
          <nav aria-label="Main" className="hidden lg:flex gap-5">{links}</nav>
          <div className="ml-auto flex items-center gap-2">{path !== "/discover" && <HeaderSearch />}<Link href="/create" aria-current={path === "/create" ? "page" : undefined} className="btn btn-quiet btn-small !hidden sm:!inline-flex !border-plum text-plum">Create a launch</Link><Bell /><WalletButton />
            <button className="btn btn-quiet btn-small lg:hidden" aria-expanded={menu} aria-controls="menu" onClick={() => setMenu(!menu)}>Menu</button>
          </div>
        </div>
        {menu && <nav id="menu" aria-label="Main" className="lg:hidden border-t border-line px-4 sm:px-6 py-3 grid grid-cols-2 gap-x-6">{links}</nav>}
      </header>
      <NetworkPrompt />
      <main id="main" className="mx-auto max-w-[1320px] px-4 sm:px-6 py-5 sm:py-6 min-h-[70vh]">{children}</main>
      <footer className="border-t border-line mt-10">
        <div className="mx-auto max-w-[1320px] px-4 sm:px-6 pt-7 pb-24 lg:pb-7 text-[13px] text-soft grid gap-2">
          <p className="max-w-3xl">Permits use ML-DSA-65, the signature standard in NIST FIPS 204. They protect launch terms. Wallet transactions on X Layer still use ordinary account signatures.</p>
          <p className="max-w-3xl">Tokens can lose all their value. Nothing on this site is investment advice.</p>
        </div>
      </footer>
      <nav aria-label="Quick links" className="lg:hidden fixed inset-x-0 bottom-0 z-40 bg-void border-t border-line grid grid-cols-4 pb-[env(safe-area-inset-bottom)]">
        {QUICK.map(([href, label, d]) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className={`grid justify-items-center gap-1 pt-2.5 pb-2 text-[12px] font-medium border-t-2 -mt-px ${path === href ? "border-plum text-plum" : "border-transparent text-soft"}`}><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden><path d={d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>{label}</Link>)}
      </nav>
      <ConnectDialog />
    </>
  );
}

function useSwitchToTarget() {
  const cfg = useConfig();
  const toast = useToast();
  const { mutateAsync, isPending } = useSwitchChain();
  return { isPending, run: async () => { try { await mutateAsync({ chainId: cfg.chainId }); } catch (e) { toast(errorText(e), "bad"); } } };
}
function NetworkPrompt() {
  const cfg = useConfig();
  const { wrongNetwork } = useAccountCtx();
  const sw = useSwitchToTarget();
  if (!wrongNetwork) return null;
  return (
    <div role="alert" className="bg-amber-tint text-amber border-b border-line">
      <div className="mx-auto max-w-[1320px] px-4 sm:px-6 py-3 flex flex-wrap items-center gap-3 justify-between">
        <p><strong>Your wallet is on another network.</strong> Switch to {cfg.chainName} to launch and trade.</p>
        <button className="btn btn-primary btn-small" disabled={sw.isPending} onClick={sw.run}>{sw.isPending ? "Check your wallet" : `Switch to ${cfg.chainName}`}</button>
      </div>
    </div>
  );
}

function WalletButton() {
  const { address, kind, signOut, setConnectOpen } = useAccountCtx();
  const [open, setOpen] = useState(false);
  const toast = useToast();
  if (!address) return <button className="btn btn-primary btn-small" onClick={() => setConnectOpen(true)}>Connect wallet</button>;
  return (
    <>
      <button className="btn btn-quiet btn-small" onClick={() => setOpen(true)} data-testid="account">{kind === "demo" && <span className="hidden sm:inline text-soft">Demo</span>}<span className="font-mono text-[13px]">{short(address)}</span></button>
      <Dialog open={open} onClose={() => setOpen(false)} title={kind === "demo" ? "Demo wallet" : "Your wallet"}>
        <p className="font-mono text-[13px] break-all">{address}</p>
        {kind === "demo" && <p className="text-soft text-[14px] mt-2">Holds example balances only. It is tied to this browser and cannot be recovered after you leave it.</p>}
        <button className="btn btn-quiet w-full mt-5" onClick={async () => { try { await signOut(); setOpen(false); } catch (e) { toast(errorText(e), "bad"); } }}>{kind === "demo" ? "Leave demo wallet" : "Disconnect"}</button>
      </Dialog>
    </>
  );
}

function ConnectDialog() {
  const cfg = useConfig();
  const { connectOpen, setConnectOpen, startDemo } = useAccountCtx();
  const { mutateAsync } = useConnect();
  const connectors = useConnectors();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (connectOpen) setError(null); }, [connectOpen]);
  const w = typeof window === "undefined" ? {} : (window as { okxwallet?: unknown; ethereum?: unknown });
  const found = connectors.filter((c) => c.type === "injected" && c.id !== "injected" && c.id !== "okxWallet");
  const okx = found.find((c) => /okx/i.test(c.name)) ?? (w.okxwallet ? connectors.find((c) => c.id === "okxWallet") : undefined);
  const others = found.filter((c) => c !== okx);
  // Fallback for wallets that inject a provider but do not announce themselves.
  if (!others.length && w.ethereum && !okx) { const g = connectors.find((c) => c.id === "injected"); if (g) others.push(g); }
  const wc = connectors.find((c) => c.id === "walletConnect");
  const run = async (id: string, fn: () => Promise<unknown>) => { setBusy(id); setError(null); try { await fn(); setConnectOpen(false); } catch (e) { setError(errorText(e)); } finally { setBusy(null); } };
  const option = (id: string, name: string, note: string, fn: () => Promise<unknown>) => (
    <button key={id} disabled={!!busy} onClick={() => run(id, fn)} className="w-full text-left rounded-[6px] border border-line px-4 py-3 hover:border-plum disabled:opacity-60"><span className="font-semibold block">{name}</span><span className="text-soft text-[14px]">{busy === id ? "Check your wallet" : note}</span></button>
  );
  return (
    <Dialog open={connectOpen} onClose={() => setConnectOpen(false)} title="Connect a wallet">
      <div className="grid gap-2.5">
        {cfg.mode === "demo" && option("demo", "Demo wallet", "Try everything with example balances. No install needed.", startDemo)}
        {okx ? option("okx", "OKX Wallet", "Detected in this browser", () => mutateAsync({ connector: okx }))
          : <a href="https://web3.okx.com/download" target="_blank" rel="noreferrer" className="rounded-[6px] border border-line px-4 py-3 hover:border-plum"><span className="font-semibold block">OKX Wallet</span><span className="text-soft text-[14px]">Not detected. Get the extension or app.</span></a>}
        {others.map((c) => option(c.uid, c.id === "injected" ? "Browser wallet" : c.name, "Detected in this browser", () => mutateAsync({ connector: c })))}
        {wc ? option("wc", "WalletConnect", "Scan a code with a mobile wallet", () => mutateAsync({ connector: wc }))
          : <div className="rounded-[6px] border border-dashed border-line px-4 py-3 text-soft"><span className="font-semibold block">WalletConnect</span><span className="text-[14px]">Not configured on this server.</span></div>}
      </div>
      {error && <p role="alert" className="text-rust text-[14px] mt-3">{error}</p>}
      {cfg.mode === "demo" && <p className="text-soft text-[13px] mt-4">In demo mode a real wallet is used only to identify you. No transaction is ever requested.</p>}
    </Dialog>
  );
}

function Bell() {
  const { signedIn } = useAccountCtx();
  const items = useNotifications();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  if (!signedIn) return null;
  const unread = items.filter((n) => !n.read).length;
  const close = async () => { setOpen(false); if (unread) { try { await api("/api/notifications", { method: "POST" }); void qc.invalidateQueries({ queryKey: ["notifications"] }); } catch { /* stays unread */ } } };
  return (
    <>
      <button className="btn btn-quiet btn-small relative" onClick={() => setOpen(true)} aria-label={unread ? `Alerts, ${unread} unread` : "Alerts"}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M3 11.500h10c-1-1-1.500-2-1.500-4.500a3.500 3.500 0 0 0-7 0c0 2.500-.5 3.500-1.500 4.500ZM6.500 14h3" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
        {unread > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-rust text-void text-[12px] leading-5">{unread}</span>}
      </button>
      <Dialog open={open} onClose={close} title="Alerts">
        {items.length === 0 ? <p className="text-soft">No alerts yet. Set one from any token page.</p> : (
          <ul className="divide-y divide-line max-h-[50vh] overflow-y-auto">{items.map((n) => <li key={n.id} className="py-3"><Link href={`/token/${n.token}`} onClick={close} className={n.read ? "" : "font-semibold"}>{n.message}</Link><div className="text-soft text-[13px]">{ago(n.at)}</div></li>)}</ul>
        )}
        <Link href="/watchlist" onClick={close} className="btn btn-quiet w-full mt-4">Manage alerts</Link>
      </Dialog>
    </>
  );
}
