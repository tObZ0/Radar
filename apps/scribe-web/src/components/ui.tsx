import Link from "next/link";
import * as React from "react";
import { cn } from "@/lib/utils";

export function Page({ children, className }: { children: React.ReactNode; className?: string }) {
  return <main className={cn("mx-auto w-full max-w-[1240px] px-5 pb-24 pt-8 sm:px-8 lg:pt-12", className)}>{children}</main>;
}

export function PageHeader({ eyebrow, title, lede, actions }: { eyebrow: string; title: React.ReactNode; lede?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="mb-10 flex flex-col gap-6 border-b border-rule pb-8 md:flex-row md:items-end md:justify-between">
      <div className="max-w-3xl">
        <div className="eyebrow mb-3">{eyebrow}</div>
        <h1 className="serif text-[2.1rem] leading-[1.08] tracking-[-0.01em] text-ink sm:text-[2.6rem]">{title}</h1>
        {lede && <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-ink-2">{lede}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Section({ title, eyebrow, actions, children, className, id }: { title?: React.ReactNode; eyebrow?: string; actions?: React.ReactNode; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn("mb-14", className)}>
      {(title || eyebrow || actions) && (
        <div className="mb-5 flex items-end justify-between gap-4 border-b border-rule pb-3">
          <div>
            {eyebrow && <div className="eyebrow mb-1 flex items-center gap-1.5 !text-lapis"><span className="h-px w-3 bg-ember" aria-hidden />{eyebrow}</div>}
            {title && <h2 className="serif text-[1.35rem] leading-tight text-ink">{title}</h2>}
          </div>
          {actions && <div className="flex items-center gap-2 text-sm">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Quiet surface for grouped content: hairline border, soft shadow, no heavy chrome. */
export function Panel({ children, className, pad = true }: { children: React.ReactNode; className?: string; pad?: boolean }) {
  return <div className={cn("rounded-2xl border border-rule bg-raised shadow-soft", pad && "p-5 sm:p-6", className)}>{children}</div>;
}

export function Stat({ label, value, sub, unavailable, className }: { label: string; value: React.ReactNode; sub?: React.ReactNode; unavailable?: string | null; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="eyebrow mb-2 flex items-center gap-1.5">{label}</div>
      {unavailable ? (
        <div title={unavailable}>
          <div className="serif text-[1.65rem] leading-none text-stone-2">—</div>
          <div className="mt-2 truncate text-xs text-stone">Unavailable</div>
        </div>
      ) : (
        <>
          <div className="serif tnum truncate text-[1.65rem] leading-none text-ink">{value}</div>
          {sub && <div className="mt-2 truncate text-xs text-stone">{sub}</div>}
        </>
      )}
    </div>
  );
}

export function StatRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-rule [&>*]:lg:pl-6 [&>*:first-child]:lg:pl-0", className)}>{children}</div>;
}

const toneClass = {
  neutral: "border-rule-strong text-ink-2 bg-transparent",
  bronze: "border-bronze/30 text-bronze bg-bronze-wash",
  moss: "border-moss/30 text-moss bg-moss/10",
  rust: "border-rust/30 text-rust bg-rust/10",
  amber: "border-amber/30 text-amber bg-amber/10",
  ember: "border-ember/30 text-ember bg-ember-wash",
  lapis: "border-lapis/25 text-lapis bg-lapis-wash",
  muted: "border-transparent text-stone bg-sunk",
};
export type Tone = keyof typeof toneClass;

export function Tag({ children, tone = "neutral", className, title }: { children: React.ReactNode; tone?: Tone; className?: string; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-full border px-2 text-[11px] font-medium tracking-wide", toneClass[tone], className)}>
      {children}
    </span>
  );
}

/** Data provenance marker: LIVE (with source), UNAVAILABLE (with reason), or DEMO. */
export function DataBadge({ status, source, reason }: { status: "live" | "unavailable" | "demo"; source?: string; reason?: string }) {
  if (status === "live") return <Tag tone="moss" title={source ? `Live from ${source}` : "Live"}>● Live{source ? ` · ${source}` : ""}</Tag>;
  if (status === "demo") return <Tag tone="amber">Demo data</Tag>;
  return (
    <Tag tone="muted" title={reason}>
      Unavailable
    </Tag>
  );
}

export function Empty({ title, children, className }: { title: string; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-2xl border border-dashed border-rule-strong px-6 py-10 text-center", className)}>
      <div className="serif text-lg text-ink">{title}</div>
      {children && <div className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-stone">{children}</div>}
    </div>
  );
}

export function Notice({ tone = "neutral", title, children }: { tone?: "neutral" | "warn" | "error"; title: string; children?: React.ReactNode }) {
  return (
    <div className={cn("rounded-xl border px-4 py-3 text-sm", tone === "error" ? "border-rust/30 bg-rust/5" : tone === "warn" ? "border-amber/30 bg-amber/5" : "border-rule bg-sunk/60")}>
      <div className={cn("font-medium", tone === "error" ? "text-rust" : tone === "warn" ? "text-amber" : "text-ink")}>{title}</div>
      {children && <div className="mt-1 leading-relaxed text-ink-2">{children}</div>}
    </div>
  );
}

export function KV({ rows, className }: { rows: [React.ReactNode, React.ReactNode][]; className?: string }) {
  return (
    <dl className={cn("divide-y divide-rule", className)}>
      {rows.map(([k, v], i) => (
        <div key={i} className="grid grid-cols-[minmax(110px,38%)_1fr] gap-4 py-2.5 text-sm">
          <dt className="text-stone">{k}</dt>
          <dd className="min-w-0 break-words text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function TextLink({ href, children, className, external }: { href: string; children: React.ReactNode; className?: string; external?: boolean }) {
  const cls = cn("text-lapis underline decoration-lapis/30 decoration-1 underline-offset-[3px] transition-colors hover:text-ember hover:decoration-ember", className);
  return external ? (
    <a href={href} target="_blank" rel="noreferrer noopener" className={cls}>
      {children}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}

export function Mono({ children, className, title }: { children: React.ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cn("font-mono text-[12.5px] tracking-tight", className)}>
      {children}
    </span>
  );
}

export function Table({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0", className)}>
      <table className="w-full border-collapse text-sm [&_td]:border-b [&_td]:border-rule [&_td]:py-3 [&_td]:pr-4 [&_td:last-child]:pr-0 [&_th]:border-b [&_th]:border-rule-strong [&_th]:pb-2.5 [&_th]:pr-4 [&_th]:text-left [&_th]:text-[11px] [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-[0.12em] [&_th]:text-stone [&_th:last-child]:pr-0 [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-sunk/50">
        {children}
      </table>
    </div>
  );
}
