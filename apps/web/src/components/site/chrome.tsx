"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { Glyph, GlyphRule, Wordmark } from "../brand";
import { useMe } from "../providers";

const LINKS = [
  { href: "/features", label: "Features" },
  { href: "/runes", label: "Explorer" },
  { href: "/status", label: "Data status" },
];

export function SiteHeader() {
  const me = useMe();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const f = () => setScrolled(window.scrollY > 8);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  const signedIn = !!me.data?.user;
  return (
    <header className={cn("sticky top-0 z-40 transition-colors", scrolled || open ? "border-b border-line bg-bg/90 backdrop-blur" : "border-b border-transparent")}>
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5">
        <Link href="/" aria-label="Runelens home"><Wordmark /></Link>
        <nav className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={cn("rounded-md px-3 py-1.5 text-sm transition-colors", path === l.href ? "text-ink" : "text-muted hover:text-ink")}>{l.label}</Link>
          ))}
        </nav>
        <div className="ml-auto hidden items-center gap-2 md:flex">
          {!signedIn && <Link href="/login" className="rounded-md px-3 py-1.5 text-sm text-muted hover:text-ink">Sign in</Link>}
          <Link href="/dashboard" className="inline-flex h-9 items-center rounded-md bg-accent px-4 text-sm font-medium text-accent-ink transition-colors hover:bg-accent-strong">Open dashboard</Link>
        </div>
        <button className="ml-auto text-muted md:hidden" onClick={() => setOpen((o) => !o)} aria-label="Menu" aria-expanded={open}>
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      {open && (
        <nav className="space-y-1 border-t border-line px-5 py-3 md:hidden">
          {LINKS.map((l) => <Link key={l.href} href={l.href} className="block rounded-md px-2 py-2 text-sm text-muted hover:bg-hover hover:text-ink">{l.label}</Link>)}
          {!signedIn && <Link href="/login" className="block rounded-md px-2 py-2 text-sm text-muted hover:bg-hover hover:text-ink">Sign in</Link>}
          <Link href="/dashboard" className="mt-2 flex h-10 items-center justify-center rounded-md bg-accent text-sm font-medium text-accent-ink">Open dashboard</Link>
        </nav>
      )}
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto max-w-6xl px-5 py-12">
        <GlyphRule names={["raidho", "uruz", "naudiz", "ehwaz", "kenaz", "ansuz", "sowilo", "tiwaz"]} className="mb-10" />
        <div className="grid gap-8 sm:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <Wordmark />
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted">Bitcoin Runes intelligence, read directly from the chain. Runelens never asks for private keys or seed phrases.</p>
          </div>
          <div>
            <div className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-faint">Product</div>
            <ul className="space-y-2 text-sm">
              <li><Link href="/dashboard" className="text-muted hover:text-ink">Dashboard</Link></li>
              <li><Link href="/features" className="text-muted hover:text-ink">Features</Link></li>
              <li><Link href="/runes" className="text-muted hover:text-ink">Rune Explorer</Link></li>
              <li><Link href="/analyst" className="text-muted hover:text-ink">AI Analyst</Link></li>
            </ul>
          </div>
          <div>
            <div className="mb-3 font-mono text-[11px] uppercase tracking-[0.16em] text-faint">Trust</div>
            <ul className="space-y-2 text-sm">
              <li><Link href="/status" className="text-muted hover:text-ink">Data status</Link></li>
              <li><Link href="/features#principles" className="text-muted hover:text-ink">How data is sourced</Link></li>
              <li><Link href="/register" className="text-muted hover:text-ink">Create an account</Link></li>
            </ul>
          </div>
        </div>
        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 text-xs text-faint">
          <span className="flex items-center gap-2"><Glyph name="othala" className="h-3.5 w-2.5" /> Runelens · Indexed from Bitcoin mainnet</span>
          <span>Figures come from the index or a named provider. Nothing is estimated.</span>
        </div>
      </div>
    </footer>
  );
}
