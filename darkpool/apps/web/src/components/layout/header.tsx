"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { Menu, X } from "lucide-react";
import { Wordmark } from "../logo";
import { cx } from "../ui";
import { NetworkChip } from "./network-chip";

export const NAV = [
  { href: "/trade", label: "Terminal" },
  { href: "/order", label: "Private order" },
  { href: "/markets", label: "Markets" },
  { href: "/pools", label: "Pools" },
  { href: "/otc", label: "OTC" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/orders", label: "History" },
  { href: "/stats", label: "Stats" },
  { href: "/docs", label: "Docs" },
];

export function Header() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1480px] items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="shrink-0" aria-label="DARKPOOL home"><Wordmark /></Link>
        <nav className="ml-4 hidden items-center gap-0.5 xl:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={cx("rounded-md px-2.5 py-1.5 text-[13px] transition-colors", path?.startsWith(n.href) ? "bg-panel-2 text-fg" : "text-muted hover:text-fg")}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <NetworkChip />
          <ConnectButton label="Connect" chainStatus="icon" accountStatus={{ smallScreen: "avatar", largeScreen: "address" }} showBalance={false} />
          <button className="grid size-9 place-items-center rounded-md text-muted hover:bg-panel-2 xl:hidden" onClick={() => setOpen(!open)} aria-label="Menu">
            {open ? <X className="size-4" /> : <Menu className="size-4" />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="border-t border-line px-4 py-2 xl:hidden">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className={cx("block rounded-md px-3 py-2.5 text-sm", path?.startsWith(n.href) ? "bg-panel-2 text-fg" : "text-muted")}>
              {n.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
