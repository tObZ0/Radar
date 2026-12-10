import Link from "next/link";
import { HashField } from "./motion/HashField";

export function Section({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`mx-auto max-w-6xl px-4 sm:px-6 ${className}`}>{children}</section>;
}

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="font-mono text-xs uppercase tracking-[0.2em] text-q">{children}</p>;
}

export function PrimaryLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="sheen glow-btc inline-flex h-11 items-center rounded-xl bg-btc px-5 text-sm font-semibold text-ink transition hover:brightness-110">
      {children}
    </Link>
  );
}

export function GhostLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex h-11 items-center rounded-xl border border-line px-5 text-sm font-medium transition hover:border-q/60 hover:bg-q-soft">
      {children}
    </Link>
  );
}

export function PageHeader({ eyebrow, title, intro }: { eyebrow: string; title: string; intro?: string }) {
  return (
    <div className="relative overflow-hidden">
      <HashField density={0.5} className="absolute inset-0 h-full w-full opacity-50 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
      <Section className="relative pt-14 pb-8 sm:pt-20">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
        {intro && <p className="mt-4 max-w-2xl text-base text-muted sm:text-lg">{intro}</p>}
      </Section>
    </div>
  );
}
