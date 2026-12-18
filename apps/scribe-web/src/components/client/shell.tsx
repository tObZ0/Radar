"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Menu, Moon, Settings, Sun, X } from "lucide-react";
import { Wordmark } from "../logo";
import { GlobalSearch } from "./search";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Observing", match: [] as string[] },
  {
    href: "/network",
    label: "Explore",
    match: ["/network", "/runes", "/ordinals"],
  },
  { href: "/ai", label: "Ask Scribe", match: ["/ai"] },
  { href: "/agent", label: "Agent", match: ["/agent", "/treasury"] },
];

type Status = {
  state: "observing" | "paused" | "offline";
  indexedHeight: number | null;
  tipHeight: number | null;
  admin: string | null;
};

export function Masthead() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    setOpen(false);
  }, [path]);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/status", { cache: "no-store" })
        .then((r) => r.json())
        .then((s: Status) => alive && setStatus(s))
        .catch(
          () =>
            alive && setStatus((p) => (p ? { ...p, state: "offline" } : null)),
        );
    load();
    const t = setInterval(load, 15_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const active = (href: string) => {
    const n = NAV.find((x) => x.href === href);
    return href === "/"
      ? path === "/"
      : (n?.match ?? [href]).some((m) => path.startsWith(m));
  };

  return (
    <header className="sticky top-0 z-40 border-b border-rule bg-paper/85 backdrop-blur-md supports-[backdrop-filter]:bg-paper/70">
      <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-6 px-5 sm:px-8">
        <Link href="/" aria-label="Scribe home" className="shrink-0">
          <Wordmark />
        </Link>
        <nav
          className="hidden flex-1 items-center gap-1 lg:flex"
          aria-label="Main"
        >
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={cn(
                "relative whitespace-nowrap rounded-lg px-3 py-1.5 text-[14px] transition-colors",
                active(n.href) ? "text-ink" : "text-stone hover:text-ink",
              )}
            >
              {n.label}
              {active(n.href) && (
                <motion.span
                  layoutId="nav-underline"
                  className="absolute inset-x-3 -bottom-[17px] h-[2px] rounded-full bg-ember"
                  transition={{ type: "spring", stiffness: 500, damping: 40 }}
                />
              )}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <div className="hidden md:block">
            <GlobalSearch />
          </div>
          <StatusPill status={status} />
          <ThemeToggle />
          <Link
            href="/settings"
            aria-label="Settings"
            title="Settings"
            className={cn(
              "inline-flex size-9 items-center justify-center rounded-xl transition-colors hover:bg-sunk hover:text-ink",
              path.startsWith("/settings") ? "bg-sunk text-ink" : "text-stone",
            )}
          >
            <Settings className="size-[18px]" />
          </Link>
          <button
            className="inline-flex size-9 items-center justify-center rounded-xl text-ink-2 hover:bg-sunk lg:hidden"
            onClick={() => setOpen((o) => !o)}
            aria-label="Menu"
            aria-expanded={open}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden border-t border-rule bg-paper lg:hidden"
          >
            <div className="mx-auto max-w-[1240px] px-5 py-4 sm:px-8">
              <div className="mb-4 md:hidden">
                <GlobalSearch />
              </div>
              <nav
                className="grid grid-cols-2 gap-1 sm:grid-cols-4"
                aria-label="Mobile"
              >
                {NAV.map((n) => (
                  <Link
                    key={n.href}
                    href={n.href}
                    className={cn(
                      "rounded-lg px-3 py-2.5 text-sm",
                      active(n.href)
                        ? "bg-sunk text-ink"
                        : "text-ink-2 hover:bg-sunk",
                    )}
                  >
                    {n.label}
                  </Link>
                ))}
              </nav>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

function StatusPill({ status }: { status: Status | null }) {
  const state = status?.state ?? "offline";
  const label = !status
    ? "Connecting"
    : state === "observing"
      ? "Observing"
      : state === "paused"
        ? "Paused"
        : "Agent offline";
  return (
    <Link
      href="/agent"
      className="hidden h-9 items-center gap-2 rounded-full border border-rule bg-raised px-3 text-[12.5px] text-ink-2 shadow-soft transition-colors hover:border-rule-strong sm:inline-flex"
      title={
        status?.indexedHeight
          ? `Indexed through block ${status.indexedHeight}`
          : undefined
      }
    >
      <span
        className={cn(
          "size-2 rounded-full",
          state === "observing"
            ? "pulse bg-ember"
            : state === "paused"
              ? "bg-amber"
              : "bg-stone-2",
        )}
      />
      <span>{label}</span>
      {status?.indexedHeight ? (
        <span className="tnum font-mono text-[11.5px] text-stone">
          {status.indexedHeight.toLocaleString("en-US")}
        </span>
      ) : null}
    </Link>
  );
}

function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);
  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("scribe-theme", next ? "dark" : "light");
  };
  return (
    <button
      onClick={toggle}
      className="inline-flex size-9 items-center justify-center rounded-xl text-stone transition-colors hover:bg-sunk hover:text-ink"
      aria-label="Toggle dark mode"
    >
      {dark ? (
        <Sun className="size-[18px]" />
      ) : (
        <Moon className="size-[18px]" />
      )}
    </button>
  );
}

const GROUPS = {
  explore: [
    { href: "/network", label: "Network" },
    { href: "/runes", label: "Runes" },
    { href: "/ordinals", label: "Ordinals" },
  ],
  agent: [
    { href: "/agent", label: "Activity" },
    { href: "/treasury", label: "Treasury" },
  ],
};

/** Second-level tabs that group related pages under one main menu item. */
export function SectionTabs({ group }: { group: keyof typeof GROUPS }) {
  const path = usePathname();
  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 pt-5 sm:px-8">
      <nav aria-label="Section" className="flex gap-1 border-b border-rule">
        {GROUPS[group].map((t) => {
          const on = path.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={on ? "page" : undefined}
              className={cn(
                "relative -mb-px border-b-2 px-3 pb-2.5 pt-1 text-[13.5px] transition-colors",
                on
                  ? "border-ember text-ink"
                  : "border-transparent text-stone hover:text-ink",
              )}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-rule">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-2 px-5 py-8 text-xs text-stone sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <span className="serif text-[13px] italic text-ink-2">
          Bitcoin writes. Scribe observes.
        </span>
        <span>
          Every figure links to chain data or is marked unavailable. Nothing
          here is financial advice.
        </span>
      </div>
    </footer>
  );
}

export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
