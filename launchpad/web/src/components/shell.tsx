"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { publicClient } from "@/lib/client";
import { APP_NAME, X_URL, config } from "@/lib/config";
import { useVault, useWallet } from "@/lib/providers";
import { short } from "@/lib/format";
import { Button, cx } from "./ui";
import { SpotlightTracker } from "./motion";

const NAV = [
  { href: "/launches", label: "Discover" },
  { href: "/create", label: "Create" },
  { href: "/fund", label: "Fund" },
  { href: "/bond", label: "Bonds" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/history", label: "History" },
  { href: "/docs", label: "Docs" },
];

export function Mark({ className }: { className?: string }) {
  // Night star: a four-point star, minimal and sharp.
  return (
    <svg viewBox="0 0 24 24" className={cx("h-6 w-6", className)} aria-hidden>
      <path d="M12 2c.8 6 1.9 7.2 8 8-6.1.8-7.2 2-8 8-.8-6-1.9-7.2-8-8 6.1-.8 7.2-2 8-8z" fill="#A496FF" transform="translate(0 2)" />
    </svg>
  );
}

function WalletButton() {
  const w = useWallet();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (w.account) {
    const wrong = w.chainId !== config.chainId;
    return (
      <div className="flex items-center gap-2">
        {wrong && (
          <Button size="sm" variant="danger" onClick={() => w.ensureChain().catch((e) => setErr(String(e.message ?? e)))}>
            Switch to Elysium
          </Button>
        )}
        <button onClick={w.disconnect} title="Disconnect" className="flex h-9 items-center gap-2 rounded-lg border border-line-strong bg-ink-800 px-3 font-mono text-[12.5px] text-fg hover:bg-ink-750">
          <span className={cx("h-1.5 w-1.5 rounded-full", wrong ? "bg-bad" : "bg-ok")} />
          {short(w.account)}
        </button>
      </div>
    );
  }
  return (
    <div className="relative">
      <Button size="sm" variant="secondary" onClick={() => (w.wallets.length > 1 ? setOpen(!open) : w.connect().catch((e) => setErr(String(e.message ?? e))))}>
        Connect wallet
      </Button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-56 rounded-xl border border-line-strong bg-ink-800 p-1.5 shadow-lift">
          {w.wallets.map((x) => (
            <button
              key={x.uuid}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-fg hover:bg-white/[0.05]"
              onClick={() => {
                setOpen(false);
                w.connect(x).catch((e) => setErr(String(e.message ?? e)));
              }}
            >
              {x.icon ? <img src={x.icon} alt="" className="h-5 w-5 rounded" /> : <span className="h-5 w-5 rounded bg-ink-700" />}
              {x.name}
            </button>
          ))}
        </div>
      )}
      {err && <div className="absolute right-0 mt-2 w-64 rounded-lg border border-bad/30 bg-ink-800 p-2 text-[12px] text-bad">{err}</div>}
    </div>
  );
}

function VaultIndicator() {
  const v = useVault();
  if (v.status === "unlocked")
    return (
      <button onClick={v.lock} className="hidden h-9 items-center gap-1.5 rounded-lg px-2.5 text-[12px] text-fg-muted hover:bg-white/[0.04] hover:text-fg sm:flex" title="Lock vault">
        <LockIcon open /> Vault open
      </button>
    );
  if (v.status === "locked")
    return (
      <Link href="/privacy" className="hidden h-9 items-center gap-1.5 rounded-lg px-2.5 text-[12px] text-fg-faint hover:text-fg sm:flex">
        <LockIcon /> Locked
      </Link>
    );
  return null;
}

function LockIcon({ open }: { open?: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="3" y="7" width="10" height="7" rx="1.5" />
      <path d={open ? "M5.5 7V5a2.5 2.5 0 014.8-1" : "M5.5 7V5a2.5 2.5 0 015 0v2"} />
    </svg>
  );
}

function NetworkStatus() {
  const q = useQuery({
    queryKey: ["net"],
    refetchInterval: 12_000,
    queryFn: async () => {
      const [id, block] = await Promise.all([publicClient.getChainId(), publicClient.getBlockNumber()]);
      return { id, block };
    },
  });
  const ok = q.data?.id === config.chainId;
  return (
    <div className="flex items-center gap-2 text-[12px] text-fg-faint">
      <span className={cx("h-1.5 w-1.5 rounded-full", q.isError ? "bg-bad" : ok ? "bg-ok" : "bg-warn")} />
      {q.isError ? "RPC unreachable" : q.data ? `Elysium · chain ${q.data.id}${ok ? "" : " (unexpected)"} · block ${q.data.block.toLocaleString()}` : "Connecting…"}
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [path]);
  return (
    <div className="flex min-h-screen flex-col">
      <SpotlightTracker />
      <header className="sticky top-0 z-40 border-b border-line bg-ink-950/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-8">
            <Link href="/" className="group flex items-center gap-2.5">
              <Mark className="transition-transform duration-700 ease-soft group-hover:rotate-90 group-hover:scale-110 drop-shadow-[0_0_8px_rgba(164,150,255,0.55)]" />
              <span className="text-[15px] font-semibold tracking-tightish text-fg">{APP_NAME}</span>
            </Link>
            <nav className="hidden items-center gap-1 lg:flex">
              {NAV.map((n) => (
                <Link
                  key={n.href}
                  href={n.href}
                  className={cx(
                    "relative rounded-md px-3 py-1.5 text-[13.5px] transition-colors duration-200",
                    path?.startsWith(n.href) ? "text-fg" : "text-fg-muted hover:text-fg",
                  )}
                >
                  {n.label}
                  <span
                    className={cx(
                      "absolute inset-x-3 -bottom-[17px] h-px bg-gradient-to-r from-transparent via-violet-400 to-transparent transition-all duration-500 ease-soft",
                      path?.startsWith(n.href) ? "opacity-100" : "scale-x-0 opacity-0",
                    )}
                  />
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-1.5">
            <a href={X_URL} target="_blank" rel="noopener noreferrer" aria-label="Nocturne on X" title="Follow @launch_nocturne" className="grid h-9 w-9 place-items-center rounded-lg text-fg-muted transition-colors hover:bg-white/[0.05] hover:text-fg">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
            </a>
            <VaultIndicator />
            <WalletButton />
            <button className="ml-1 grid h-9 w-9 place-items-center rounded-lg text-fg-muted hover:bg-white/[0.05] lg:hidden" onClick={() => setMenu(!menu)} aria-label="Menu">
              <svg viewBox="0 0 16 16" className="h-4 w-4" stroke="currentColor" strokeWidth="1.5">
                <path d={menu ? "M3 3l10 10M13 3L3 13" : "M2 4.5h12M2 8h12M2 11.5h12"} />
              </svg>
            </button>
          </div>
        </div>
        {menu && (
          <nav className="border-t border-line px-4 pb-4 pt-2 lg:hidden">
            {[...NAV, { href: "/privacy", label: "Privacy settings" }].map((n) => (
              <Link key={n.href} href={n.href} className={cx("block rounded-md px-2 py-2.5 text-[15px]", path?.startsWith(n.href) ? "text-fg" : "text-fg-muted")}>
                {n.label}
              </Link>
            ))}
          </nav>
        )}
      </header>
      {config.deployment && !config.relayerUrl && (
        <div className="border-b border-violet-500/15 bg-gradient-to-r from-violet-500/[0.07] via-violet-500/[0.03] to-transparent">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-[13px] sm:px-6">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-60" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-ok" />
            </span>
            <span className="font-medium text-fg">Contracts live on Elysium mainnet</span>
            <span className="text-fg-muted">Deposits and launches open when the public relayer comes online.</span>
            <Link href="/docs#contracts" className="text-violet-300 hover:text-violet-200">View contracts →</Link>
          </div>
        </div>
      )}
      {!config.deployment && (
        <div className="border-b border-violet-500/15 bg-gradient-to-r from-violet-500/[0.07] via-violet-500/[0.03] to-transparent">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-[13px] sm:px-6">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-violet-400 opacity-60" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-violet-400" />
            </span>
            <span className="font-medium text-violet-200">Launching soon on Elysium mainnet</span>
            <span className="text-fg-muted">Contracts are being deployed. Explore how it works in the meantime.</span>
            <Link href="/docs" className="text-violet-300 hover:text-violet-200">Read the docs →</Link>
          </div>
        </div>
      )}
      <main key={path} className="fade-in mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6 sm:py-14">{children}</main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <NetworkStatus />
          <div className="flex gap-5 text-[12px] text-fg-faint">
            <Link href="/privacy" className="hover:text-fg">Privacy settings</Link>
            <Link href="/docs#threat-model" className="hover:text-fg">Threat model</Link>
            <a href={X_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 hover:text-fg">
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg> @launch_nocturne
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
