"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Bell, BookOpen, Crosshair, Eye, GitCompareArrows, LayoutGrid, Network, Search, Settings, ScanLine, UserRound } from "lucide-react";
import { useApi } from "@/lib/client/api";
import type { WorkspaceInfo } from "@/lib/client/types";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Overview", icon: LayoutGrid },
  { href: "/explorer", label: "Wallet Explorer", icon: Search },
  { href: "/profile", label: "Wallet DNA Profile", icon: ScanLine, match: /^\/(profile|wallet\/[^/]+\/[^/]+$)/ },
  { href: "/connections", label: "Wallet Connections", icon: Network, match: /^\/(connections|wallet\/.+\/connections)/ },
  { href: "/trading", label: "Trading Intelligence", icon: Activity, match: /^\/(trading|wallet\/.+\/trading)/ },
  { href: "/scanner", label: "Early Entry Scanner", icon: Crosshair },
  { href: "/compare", label: "Wallet Comparison", icon: GitCompareArrows },
  { href: "/watchlist", label: "Watchlist", icon: Eye },
  { href: "/alerts", label: "Alerts", icon: Bell, badge: true },
];
const FOOT = [
  { href: "/methodology", label: "Methodology", icon: BookOpen },
  { href: "/settings", label: "Settings", icon: Settings },
];

function Mark() {
  // Two offset strands joined by rungs: a compact, geometric DNA mark.
  return (
    <svg viewBox="0 0 20 20" className="size-5" aria-hidden>
      <rect width="20" height="20" rx="5" fill="#161a23" stroke="#2e323d" />
      <path d="M6 4c0 4 8 4 8 6s-8 2-8 6" stroke="#4c8dff" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M14 4c0 4-8 4-8 6s8 2 8 6" stroke="#9b84ff" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function Sidebar() {
  const path = usePathname();
  const { data: ws } = useApi<WorkspaceInfo>(["workspace"], "/api/workspace", { refetchInterval: 60_000 });
  const item = (n: (typeof NAV)[number] | (typeof FOOT)[number]) => {
    const active = "match" in n && n.match ? n.match.test(path) : n.href === "/" ? path === "/" : path.startsWith(n.href);
    const Icon = n.icon;
    return (
      <Link
        key={n.href}
        href={n.href}
        aria-current={active ? "page" : undefined}
        className={cn("group flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] text-muted transition-colors hover:bg-hover hover:text-fg", active && "bg-elevated text-fg shadow-[inset_2px_0_0_var(--accent)]")}
      >
        <Icon className={cn("size-[15px] shrink-0", active ? "text-accent" : "text-faint group-hover:text-fg-2")} />
        <span className="truncate">{n.label}</span>
        {"badge" in n && n.badge && ws?.unreadAlerts ? <span className="num ml-auto rounded bg-accent-soft px-1.5 text-[10.5px] font-medium text-accent">{ws.unreadAlerts}</span> : null}
      </Link>
    );
  };
  return (
    <aside className="sticky top-0 hidden h-screen w-[228px] shrink-0 flex-col border-r border-line bg-[#0c0d11] lg:flex">
      <Link href="/" className="flex h-12 items-center gap-2.5 border-b border-line px-4">
        <Mark />
        <span className="text-[13.5px] font-semibold tracking-tight text-fg">Wallet DNA</span>
        <span className="ml-auto rounded border border-line-strong px-1 text-[9.5px] font-medium tracking-wider text-faint">BETA</span>
      </Link>
      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-2" aria-label="Main">
        <div className="label-caps px-2.5 pb-1 pt-2 text-[9.5px] text-faint">Intelligence</div>
        {NAV.slice(0, 7).map(item)}
        <div className="label-caps px-2.5 pb-1 pt-4 text-[9.5px] text-faint">Monitoring</div>
        {NAV.slice(7).map(item)}
      </nav>
      <div className="border-t border-line p-2">
        {FOOT.map(item)}
        {ws ? (
          <div className="mt-2 rounded-md border border-line bg-panel px-2.5 py-2 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="font-medium text-fg-2">{ws.plan === "PRO" ? "Pro plan" : "Free plan"}</span>
              {ws.limits.dailyInvestigations !== null ? (
                <span className="num text-muted">
                  {ws.usage.investigations}/{ws.limits.dailyInvestigations} today
                </span>
              ) : (
                <span className="text-muted">Unlimited</span>
              )}
            </div>
            {ws.limits.dailyInvestigations !== null ? (
              <div className="mt-1.5 h-0.5 overflow-hidden rounded bg-line">
                <div className="h-full bg-accent" style={{ width: `${Math.min(100, (ws.usage.investigations / ws.limits.dailyInvestigations) * 100)}%` }} />
              </div>
            ) : null}
            <Link href="/settings#account" className="mt-2 flex items-center gap-1.5 border-t border-line pt-1.5 text-muted hover:text-fg" data-testid="sidebar-account">
              <UserRound className={cn("size-3 shrink-0", ws.account ? "text-up" : "text-faint")} />
              {ws.account ? (
                <span className="truncate" title={ws.account.email}>
                  {ws.account.email}
                </span>
              ) : (
                <span className="truncate">Anonymous · Sign in</span>
              )}
            </Link>
          </div>
        ) : null}
      </div>
    </aside>
  );
}

export function MobileNav() {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-line px-3 py-2 lg:hidden" aria-label="Main">
      {[...NAV, ...FOOT].map((n) => (
        <Link key={n.href} href={n.href} className={cn("shrink-0 rounded px-2 py-1 text-xs text-muted", (n.href === "/" ? path === "/" : path.startsWith(n.href)) && "bg-elevated text-fg")}>
          {n.label}
        </Link>
      ))}
    </nav>
  );
}
