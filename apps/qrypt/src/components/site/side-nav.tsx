"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** Section navigation: a column on wide screens, a wrapping row on narrow ones. */
export function SideNav({ label, items }: { label: string; items: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav aria-label={label} className="lg:sticky lg:top-24 lg:self-start">
      <ul className="flex flex-wrap gap-1 lg:flex-col">
        {items.map((i) => (
          <li key={i.href}>
            <Link
              href={i.href}
              aria-current={path === i.href ? "page" : undefined}
              className={cn("block rounded-lg px-3 py-2 text-sm font-medium transition-colors", path === i.href ? "bg-violet/18 text-fg" : "text-muted hover:bg-surface-2 hover:text-fg")}
            >
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SectionShell({ label, items, children }: { label: string; items: { href: string; label: string }[]; children: React.ReactNode }) {
  return (
    <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-8 px-4 pt-8 sm:px-6 lg:grid-cols-[12rem_minmax(0,1fr)] lg:pt-12">
      <SideNav label={label} items={items} />
      <div className="min-w-0 max-w-3xl">{children}</div>
    </div>
  );
}
