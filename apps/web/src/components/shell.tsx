"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Bell, Bot, Coins, Gauge, GitFork, LayoutDashboard, ListChecks, LogOut, Menu, Search, Settings, Sparkles, Wallet, X } from "lucide-react";
import { api, qs } from "@/lib/client";
import { cn } from "@/lib/cn";
import type { SearchResult } from "@/lib/types";
import { useLive, useMe } from "./providers";

const NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/runes", label: "Rune Explorer", icon: Coins },
  { href: "/wallets", label: "Wallet Intelligence", icon: Wallet },
  { href: "/smart-money", label: "Smart Money", icon: Sparkles },
  { href: "/etchings", label: "Etching Monitor", icon: Activity },
  { href: "/flow", label: "Rune Flow", icon: GitFork },
  { href: "/analyst", label: "AI Analyst", icon: Bot },
  { href: "/alerts", label: "Alerts", icon: Bell },
  { href: "/watchlists", label: "Watchlists", icon: ListChecks },
];

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  if (path === "/login" || path === "/register") return <>{children}</>;
  return (
    <div className="flex min-h-dvh">
      <aside className={cn("fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-line bg-surface transition-transform lg:translate-x-0", open ? "translate-x-0" : "-translate-x-full")}>
        <Link href="/" className="flex h-14 items-center gap-2.5 px-5">
          <img src="/icon.svg" alt="" className="size-6" />
          <span className="text-[15px] font-semibold tracking-tight">Rune Intelligence</span>
        </Link>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
          {NAV.map((n) => {
            const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} className={cn("flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] transition-colors", active ? "bg-hover text-ink" : "text-muted hover:bg-hover/60 hover:text-ink")}>
                <n.icon className={cn("size-4", active ? "text-accent" : "text-faint")} />
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="space-y-0.5 border-t border-line px-3 py-3">
          <Link href="/status" className={cn("flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] text-muted hover:bg-hover/60 hover:text-ink", path === "/status" && "bg-hover text-ink")}>
            <Gauge className="size-4 text-faint" /> Data status
          </Link>
          <Link href="/settings" className={cn("flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] text-muted hover:bg-hover/60 hover:text-ink", path === "/settings" && "bg-hover text-ink")}>
            <Settings className="size-4 text-faint" /> Settings
          </Link>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setOpen(false)} />}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-bg/90 px-4 backdrop-blur lg:px-6">
          <button className="text-muted lg:hidden" onClick={() => setOpen((o) => !o)} aria-label="Menu">
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-3">
            <LiveTip />
            <UserArea />
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 lg:px-6">{children}</main>
      </div>
    </div>
  );
}

function LiveTip() {
  const live = useLive();
  return (
    <Link href="/status" className="hidden items-center gap-2 rounded-md px-2 py-1 text-xs text-muted hover:bg-hover sm:flex" title={live.connected ? "Live: receiving new blocks" : "Live updates disconnected, retrying"}>
      <span className={cn("size-1.5 rounded-full", live.connected ? "bg-up" : "bg-faint")} />
      <span className="tnum">{live.height !== null ? `Block ${live.height.toLocaleString("en-US")}` : "Connecting…"}</span>
    </Link>
  );
}

function UserArea() {
  const { data } = useMe();
  const live = useLive();
  const qc = useQueryClient();
  const router = useRouter();
  if (!data) return null;
  if (!data.user)
    return (
      <Link href="/login" className="rounded-md bg-raised px-3 py-1.5 text-xs font-medium shadow-[inset_0_0_0_1px_var(--color-line-strong)] hover:bg-hover">
        Sign in
      </Link>
    );
  return (
    <div className="flex items-center gap-1">
      <Link href="/alerts" className="relative rounded-md p-1.5 text-muted hover:bg-hover hover:text-ink" aria-label={`${live.unread} unread alerts`}>
        <Bell className="size-4" />
        {live.unread > 0 && <span className="tnum absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] font-semibold leading-4 text-accent-ink">{live.unread > 99 ? "99+" : live.unread}</span>}
      </Link>
      <span className="hidden max-w-40 truncate px-2 text-xs text-muted md:inline">{data.user.displayName ?? data.user.email}</span>
      <button
        className="rounded-md p-1.5 text-muted hover:bg-hover hover:text-ink"
        aria-label="Sign out"
        title="Sign out"
        onClick={async () => {
          await api("/api/auth/logout", { method: "POST", body: {} });
          qc.clear();
          router.push("/");
          router.refresh();
        }}
      >
        <LogOut className="size-4" />
      </button>
    </div>
  );
}

function GlobalSearch() {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const deb = useDebounced(q.trim(), 200);
  const { data, isFetching } = useQuery({ queryKey: ["search", deb], queryFn: () => api<{ results: SearchResult[] }>(`/api/search${qs({ q: deb })}`), enabled: deb.length >= 2 });
  const results = deb.length >= 2 ? (data?.results ?? []) : [];
  const go = (r: SearchResult) => {
    setOpen(false);
    setQ("");
    router.push(r.type === "rune" ? `/runes/${encodeURIComponent(r.id)}` : r.type === "wallet" ? `/wallets/${r.id}` : `/tx/${r.id}`);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "/" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  return (
    <div className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-faint" />
      <input
        ref={ref}
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setSel(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, results.length - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
          if (e.key === "Enter" && results[sel]) go(results[sel]);
          if (e.key === "Escape") ref.current?.blur();
        }}
        placeholder="Search rune, address, txid…"
        aria-label="Search"
        className="h-9 w-full rounded-md bg-surface pr-8 pl-8 text-sm shadow-[inset_0_0_0_1px_var(--color-line)] placeholder:text-faint focus:shadow-[inset_0_0_0_1px_var(--color-line-strong)] focus:outline-none"
      />
      <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-line px-1 text-[10px] text-faint sm:block">/</kbd>
      {open && deb.length >= 2 && (
        <div role="listbox" aria-label="Search results" className="pop absolute top-11 right-0 left-0 z-50 max-h-96 overflow-y-auto py-1">
          {results.length === 0 && <div className="px-3 py-3 text-xs text-faint">{isFetching ? "Searching…" : "No matching rune, address or transaction in the index."}</div>}
          {results.map((r, i) => (
            <button key={`${r.type}:${r.id}`} role="option" aria-selected={i === sel} onMouseDown={() => go(r)} className={cn("flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm", i === sel ? "bg-hover" : "hover:bg-hover/60")}>
              <span className="min-w-0 truncate text-ink">{r.label}</span>
              <span className="shrink-0 text-[11px] text-faint">{r.type === "rune" ? r.sub : r.type === "wallet" ? "Wallet" : r.sub}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function useDebounced<T>(v: T, ms: number): T {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}
