"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/cn";
import { navGroups } from "./nav";
import { NetworkPill } from "./network-pill";
import { WalletButton } from "./wallet-button";
import { IdentityChip } from "./identity-chip";
import { XLink } from "@/components/brand/x-link";

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="grid gap-7">
      {navGroups.map((g) => (
        <div key={g.label}>
          <div className="eyebrow mb-2 px-3 !text-[10px] !text-fog">{g.label}</div>
          <ul className="grid gap-0.5">
            {g.items.map((item) => {
              const active = item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    className={cn(
                      "relative flex items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] transition-colors",
                      active ? "text-bone" : "text-mist hover:text-silver",
                    )}
                    aria-current={active ? "page" : undefined}
                  >
                    {active && (
                      <motion.span
                        layoutId="nav-active"
                        className="absolute inset-0 rounded-xl bg-white/[0.045] shadow-[inset_0_1px_0_rgb(255_255_255/0.04),inset_0_0_0_1px_rgb(235_235_240/0.06)]"
                        transition={{ type: "spring", bounce: 0.15, duration: 0.5 }}
                      />
                    )}
                    <Icon className="relative size-4" strokeWidth={1.6} />
                    <span className="relative">{item.label}</span>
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

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => setDrawer(false), [pathname]);

  return (
    <div className="relative min-h-dvh">
      {/* ambient light */}
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 h-[480px] bg-[radial-gradient(60%_60%_at_60%_0%,rgb(255_255_255/0.05),transparent)]" />

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-ink/80 px-4 py-6 backdrop-blur-xl lg:flex">
        <Link href="/" className="mb-10 px-3">
          <Logo />
        </Link>
        <NavList />
        <div className="mt-auto grid gap-4 px-3 text-[11px] leading-relaxed text-fog">
          <XLink label className="text-[12px] text-mist" />
          <div>
            Non-custodial · ERC-5564
            <br />
            Keys never leave this tab.
          </div>
        </div>
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-line bg-void/70 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 md:px-8">
            <button className="-ml-1 rounded-lg p-2 text-silver lg:hidden" onClick={() => setDrawer(true)} aria-label="Open navigation">
              <Menu className="size-5" />
            </button>
            <Link href="/" className="lg:hidden">
              <Logo />
            </Link>
            <div className="ml-auto flex items-center gap-2">
              <NetworkPill className="hidden md:inline-flex" />
              <IdentityChip />
              <WalletButton />
            </div>
          </div>
        </header>

        <AnimatePresence mode="wait">
          <motion.main
            key={pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto max-w-6xl px-4 pt-10 pb-24 md:px-8 md:pt-14"
          >
            {children}
          </motion.main>
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {drawer && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <motion.div className="absolute inset-0 bg-black/70" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} />
            <motion.aside
              className="absolute inset-y-0 left-0 flex w-72 flex-col bg-ink px-4 py-6 shadow-[var(--shadow-float)]"
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: "spring", bounce: 0, duration: 0.4 }}
            >
              <div className="mb-8 flex items-center justify-between px-3">
                <Logo />
                <button onClick={() => setDrawer(false)} className="rounded-lg p-2 text-mist" aria-label="Close navigation">
                  <X className="size-4" />
                </button>
              </div>
              <NavList onNavigate={() => setDrawer(false)} />
              <NetworkPill className="mt-auto self-start" />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
