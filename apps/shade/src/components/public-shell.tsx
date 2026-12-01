"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { NetworkPill } from "@/components/shell/network-pill";
import { WalletButton } from "@/components/shell/wallet-button";
import { XLink } from "@/components/brand/x-link";

/** Minimal chrome for public pages (pay links, requests, invoices) opened by payers. */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-dvh">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(50%_60%_at_50%_0%,rgb(255_255_255/0.06),transparent)]" />
      <header className="relative border-b border-line">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-5">
          <Link href="/">
            <Logo />
          </Link>
          <div className="flex items-center gap-2">
            <NetworkPill className="hidden sm:inline-flex" />
            <WalletButton />
          </div>
        </div>
      </header>
      <main className="relative mx-auto max-w-5xl px-5 pt-12 pb-24 md:pt-16">{children}</main>
      <footer className="relative mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 pb-10 text-xs text-fog">
        <span>Paid through SHADE · ERC-5564 stealth payments · Nothing about this link is sent to a server.</span>
        <XLink label className="text-mist" />
      </footer>
    </div>
  );
}
