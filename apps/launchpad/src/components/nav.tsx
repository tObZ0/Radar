"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import { Menu, X } from "lucide-react";
import { useAccount, useReadContract } from "wagmi";
import { NetworkSelect, WalletButton } from "./wallet";
import { launchFactoryAbi } from "@/lib/abi";
import { LAUNCH_FACTORY } from "@/lib/contracts";
import { LAUNCH_CHAIN } from "@/lib/chains";
import { cn } from "@/lib/format";
import { LOGO_GRADIENT, LOGO_PATH } from "@/lib/logo";

const LINKS = [
  { href: "/", label: "Launchpad" },
  { href: "/explore", label: "Explore" },
  { href: "/create", label: "Create Launch" },
  { href: "/elysium-index", label: "Index" },
  { href: "/staking", label: "Staking" },
  { href: "/analytics", label: "Analytics" },
  { href: "/learn", label: "Learn" },
];

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <svg viewBox="0 0 64 64" className="size-8" aria-hidden>
        <defs>
          <linearGradient id="aetherpad-logo" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor={LOGO_GRADIENT.from} />
            <stop offset="1" stopColor={LOGO_GRADIENT.to} />
          </linearGradient>
        </defs>
        <path d={LOGO_PATH} fill="url(#aetherpad-logo)" />
      </svg>
      <span className="hidden text-[15px] font-semibold tracking-tight min-[400px]:inline">Aether<span className="text-muted">pad</span></span>
    </Link>
  );
}

export function Nav() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const { address } = useAccount();
  const { data: owner } = useReadContract({ address: LAUNCH_FACTORY, abi: launchFactoryAbi, functionName: "owner", chainId: LAUNCH_CHAIN.id, query: { enabled: Boolean(LAUNCH_FACTORY && address) } });
  const links = address && owner && address.toLowerCase() === String(owner).toLowerCase() ? [...LINKS, { href: "/admin", label: "Admin" }] : LINKS;
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1320px] items-center gap-3 px-4 sm:gap-6 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-1 lg:flex">
          {links.map((l) => (
            <Link key={l.href} href={l.href}
              className={cn("rounded-md px-3 py-1.5 text-sm transition-colors", active(l.href) ? "bg-surface-2 text-fg" : "text-muted hover:text-fg")}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <NetworkSelect />
          <WalletButton />
          <button className="rounded-lg border border-line p-2 lg:hidden" onClick={() => setOpen((o) => !o)} aria-label="Menu">
            {open ? <X className="size-4" /> : <Menu className="size-4" />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="animate-fade border-t border-line px-4 py-2 lg:hidden">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={cn("block rounded-md px-3 py-2.5 text-sm", active(l.href) ? "bg-surface-2 text-fg" : "text-muted")}>{l.label}</Link>
          ))}
        </nav>
      )}
    </header>
  );
}
