"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import {
  Activity,
  Bell,
  Boxes,
  Compass,
  Droplets,
  FileSearch,
  Gauge,
  Menu,
  Moon,
  Settings,
  ShieldAlert,
  Star,
  Sun,
  Coins,
  Wallet,
  Waves,
  Hammer,
  Rewind,
} from "lucide-react";
import { Sheet } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Wordmark } from "./logo";
import { GlobalSearch } from "./global-search";
import { NotificationCenter } from "./notifications";
import { useNetwork } from "./network";
import { ChainSelect } from "./chain-select";
import { useTheme } from "./theme";

export const NAV = [
  { href: "/app", label: "Dashboard", icon: Gauge, group: "Overview" },
  { href: "/app/discover", label: "Discover", icon: Compass, group: "Overview" },
  { href: "/app/tokens", label: "Tokens", icon: Coins, group: "Intelligence" },
  { href: "/app/wallets", label: "Wallets", icon: Wallet, group: "Intelligence" },
  { href: "/app/liquidity", label: "Liquidity", icon: Droplets, group: "Intelligence" },
  { href: "/app/whales", label: "Whales", icon: Waves, group: "Intelligence" },
  { href: "/app/contracts", label: "Contracts", icon: ShieldAlert, group: "Intelligence" },
  { href: "/app/deployers", label: "Deployers", icon: Hammer, group: "Intelligence" },
  { href: "/app/replay", label: "Rug Replay", icon: Rewind, group: "Intelligence" },
  { href: "/app/transactions", label: "Transactions", icon: Activity, group: "Intelligence" },
  { href: "/app/alerts", label: "Alerts", icon: Bell, group: "Monitoring" },
  { href: "/app/watchlist", label: "Watchlist", icon: Star, group: "Monitoring" },
  { href: "/app/settings", label: "Settings", icon: Settings, group: "Account" },
] as const;

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const groups = [...new Set(NAV.map((n) => n.group))];
  return (
    <nav className="space-y-5" aria-label="Main">
      {groups.map((g) => (
        <div key={g}>
          <div className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted/80">{g}</div>
          <ul className="space-y-0.5">
            {NAV.filter((n) => n.group === g).map((n) => {
              const active = n.href === "/app" ? path === "/app" : path.startsWith(n.href) || (n.href === "/app/tokens" && path.startsWith("/app/token/")) || (n.href === "/app/wallets" && path.startsWith("/app/wallet/"));
              return (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    onClick={onNavigate}
                    className={cn("flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-muted hover:bg-surface-2 hover:text-fg", active && "bg-surface-2 text-fg")}
                    aria-current={active ? "page" : undefined}
                  >
                    <n.icon className={cn("size-4", active && "text-primary")} />
                    {n.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function ThemeToggle() {
  const { resolved, setTheme } = useTheme();
  return (
    <button className="rounded-md p-2 text-muted hover:bg-surface-2 hover:text-fg" aria-label="Toggle theme" onClick={() => setTheme(resolved === "dark" ? "light" : "dark")}>
      {resolved === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const { chain, setChain } = useNetwork();
  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 flex-col border-r border-border bg-surface px-3 py-4 lg:flex">
        <Link href="/" className="mb-6 px-2" aria-label="RADAR home">
          <Wordmark />
        </Link>
        <div className="flex-1 overflow-y-auto">
          <Nav />
        </div>
        <div className="mt-4 rounded-md border border-border p-2 text-[11px] text-muted">
          <div className="flex items-center gap-1.5">
            <Boxes className="size-3.5" /> Active network
          </div>
          <div className="mt-1 font-medium text-fg">{chain.name}</div>
          {chain.testnet && <div className="text-warn">Testnet — no real value</div>}
        </div>
      </aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <Link href="/" className="mb-6 block px-2" onClick={() => setOpen(false)}>
          <Wordmark />
        </Link>
        <Nav onNavigate={() => setOpen(false)} />
      </Sheet>
      <div className="lg:pl-56">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-bg/90 px-3 backdrop-blur sm:px-5">
          <button className="rounded-md p-2 text-muted hover:bg-surface-2 lg:hidden" aria-label="Open navigation" onClick={() => setOpen(true)} data-testid="mobile-nav">
            <Menu className="size-5" />
          </button>
          <GlobalSearch className="min-w-0 flex-1 md:max-w-xl" />
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <ChainSelect value={chain.slug} onChange={setChain} className="hidden w-40 md:block" id="network-select" />
            <NotificationCenter />
            <ThemeToggle />
            <ConnectButton chainStatus="none" showBalance={false} accountStatus={{ smallScreen: "avatar", largeScreen: "address" }} label="Connect" />
          </div>
        </header>
        <div className="border-b border-border px-3 py-2 md:hidden">
          <ChainSelect value={chain.slug} onChange={setChain} className="w-full" />
        </div>
        <main className="mx-auto max-w-[1400px] px-3 py-5 sm:px-5 sm:py-6">{children}</main>
      </div>
    </div>
  );
}
