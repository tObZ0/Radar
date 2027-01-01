"use client";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const links = [
  { href: "/lab/keys", section: "/lab", label: "Security Lab" },
  { href: "/xlayer", section: "/xlayer", label: "X Layer" },
  { href: "/docs", section: "/docs", label: "Docs" },
  { href: "/security", section: "/security", label: "Security" },
];

export function Nav() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const items = (mobile: boolean) =>
    links.map((l) => (
      <Link
        key={l.href}
        href={l.href}
        aria-current={path.startsWith(l.section) ? "page" : undefined}
        className={cn("rounded-lg px-3 py-2 font-medium transition-colors hover:text-fg", mobile ? "block py-3 text-base" : "text-sm", path.startsWith(l.section) ? "text-fg" : "text-muted")}
      >
        {l.label}
      </Link>
    ));
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-bg/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" aria-label="QRYPT home" className="rounded"><Logo /></Link>
        <nav aria-label="Main" className="hidden flex-1 items-center gap-1 md:flex">{items(false)}</nav>
        <Button asChild size="sm" className="max-md:hidden"><Link href="/lab/keys">Open Security Lab</Link></Button>
        <button type="button" aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen(!open)} className="-mr-2 ml-auto grid size-11 place-items-center rounded-lg md:hidden">
          {open ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>
      {open && <nav id="mobile-nav" aria-label="Main" className="border-t border-border px-2 py-2 md:hidden">{items(true)}</nav>}
    </header>
  );
}
