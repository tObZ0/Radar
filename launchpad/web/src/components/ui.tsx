"use client";
import Link from "next/link";
import { useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { addressUrl } from "@/lib/config";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "ghost" | "danger";
const variants: Record<Variant, string> = {
  primary:
    "relative overflow-hidden bg-gradient-to-b from-violet-400 to-violet-600 text-white shadow-[0_1px_0_0_rgba(255,255,255,0.25)_inset,0_10px_30px_-10px_rgba(139,122,245,0.75)] hover:shadow-[0_1px_0_0_rgba(255,255,255,0.3)_inset,0_14px_40px_-10px_rgba(139,122,245,0.95)] hover:-translate-y-px before:absolute before:inset-0 before:-translate-x-full before:bg-gradient-to-r before:from-transparent before:via-white/20 before:to-transparent before:transition-transform before:duration-700 hover:before:translate-x-full",
  secondary: "bg-ink-750 text-fg border border-line-strong hover:bg-ink-700",
  ghost: "text-fg-muted hover:text-fg hover:bg-white/[0.04]",
  danger: "bg-bad/10 text-bad border border-bad/30 hover:bg-bad/15",
};

export function Button({
  variant = "primary",
  size = "md",
  loading,
  className,
  children,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg"; loading?: boolean }) {
  return (
    <button
      {...p}
      disabled={p.disabled || loading}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all duration-200 ease-soft focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-45",
        size === "sm" && "h-8 px-3 text-[13px]",
        size === "md" && "h-10 px-4 text-sm",
        size === "lg" && "h-12 px-6 text-[15px]",
        variants[variant],
        className,
      )}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function ButtonLink({ href, variant = "primary", className, children }: { href: string; variant?: Variant; className?: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className={cx(
        "inline-flex h-11 items-center justify-center gap-2 rounded-lg px-5 text-sm font-medium transition-all duration-200 ease-soft focus-visible:outline-none focus-visible:shadow-focus",
        variants[variant],
        className,
      )}
    >
      {children}
    </Link>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cx("inline-block h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-current border-t-transparent", className)} />;
}

export function Card({ children, className, pad = true }: { children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <div className={cx("spot rounded-2xl border border-line bg-ink-850/90 shadow-card backdrop-blur-sm transition-colors duration-300 hover:border-white/[0.1]", pad && "p-5 sm:p-6", className)}>
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-5 flex items-start justify-between gap-4">
      <div>
        <h3 className="text-[15px] font-semibold tracking-tightish text-fg">{title}</h3>
        {subtitle && <p className="mt-1 text-[13px] leading-relaxed text-fg-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="relative mb-8 flex flex-col gap-4 sm:mb-10 sm:flex-row sm:items-end sm:justify-between">
      <div aria-hidden className="pointer-events-none absolute -left-24 -top-24 h-56 w-96 rounded-full bg-violet-600/[0.08] blur-[90px]" />
      <div className="relative max-w-2xl animate-rise">
        {eyebrow && (
          <div className="mb-3 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.18em] text-violet-400">
            <svg viewBox="0 0 24 24" className="h-2.5 w-2.5 animate-twinkle"><path d="M12 2c.8 6 1.9 7.2 8 8-6.1.8-7.2 2-8 8-.8-6-1.9-7.2-8-8 6.1-.8 7.2-2 8-8z" fill="currentColor" transform="translate(0 2)" /></svg>
            {eyebrow}
          </div>
        )}
        <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-fg sm:text-[34px]">{title}</h1>
        {description && <p className="mt-3 text-[15px] leading-relaxed text-fg-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

type Tone = "neutral" | "violet" | "ok" | "warn" | "bad";
const tones: Record<Tone, string> = {
  neutral: "bg-white/[0.04] text-fg-muted border-line",
  violet: "bg-violet-500/10 text-violet-300 border-violet-500/25",
  ok: "bg-ok/10 text-ok border-ok/25",
  warn: "bg-warn/10 text-warn border-warn/25",
  bad: "bg-bad/10 text-bad border-bad/25",
};
export function Badge({ tone = "neutral", children, dot }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11.5px] font-medium", tones[tone])}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function Notice({ tone = "neutral", title, children }: { tone?: Tone; title?: ReactNode; children: ReactNode }) {
  const bar = { neutral: "bg-fg-faint", violet: "bg-violet-500", ok: "bg-ok", warn: "bg-warn", bad: "bg-bad" }[tone];
  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-ink-800 px-4 py-3.5 pl-5 text-[13px] leading-relaxed text-fg-muted">
      <span className={cx("absolute inset-y-0 left-0 w-[3px]", bar)} />
      {title && <div className="mb-1 font-medium text-fg">{title}</div>}
      {children}
    </div>
  );
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-fg">{label}</span>
      {children}
      {error ? <span className="mt-1.5 block text-[12px] text-bad">{error}</span> : hint ? <span className="mt-1.5 block text-[12px] leading-relaxed text-fg-faint">{hint}</span> : null}
    </label>
  );
}

export function Input({ className, suffix, ...p }: InputHTMLAttributes<HTMLInputElement> & { suffix?: ReactNode }) {
  return (
    <div className="relative">
      <input
        {...p}
        className={cx(
          "h-11 w-full rounded-lg border border-line-strong bg-ink-900 px-3.5 text-sm text-fg placeholder:text-fg-faint transition-colors duration-150 focus:border-violet-500/60 focus:outline-none focus:shadow-focus disabled:opacity-60",
          suffix ? "pr-16" : "",
          className,
        )}
      />
      {suffix && <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-[12px] font-medium text-fg-faint">{suffix}</span>}
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div>
      <div className="text-[12px] text-fg-faint">{label}</div>
      <div className="mt-1 text-[20px] font-semibold tracking-tightish text-fg tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-[12px] text-fg-muted">{sub}</div>}
    </div>
  );
}

export function KV({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="divide-y divide-line">
      {rows.map(([k, v], i) => (
        <div key={i} className="flex items-start justify-between gap-6 py-2.5 text-[13px]">
          <dt className="shrink-0 text-fg-muted">{k}</dt>
          <dd className="min-w-0 text-right text-fg tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx("font-mono text-[12.5px]", className)}>{children}</span>;
}

export function Copy({ value, display }: { value: string; display?: ReactNode }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(value).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        }).catch(() => undefined); // clipboard permission denied: nothing to do
      }}
      className="group inline-flex max-w-full items-center gap-1.5 font-mono text-[12.5px] text-fg hover:text-violet-300"
      title="Copy"
    >
      <span className="truncate">{display ?? value}</span>
      <span className="text-[10px] text-fg-faint group-hover:text-violet-400">{done ? "copied" : "copy"}</span>
    </button>
  );
}

export function AddressLink({ address, label }: { address: string; label?: string }) {
  const url = addressUrl(address);
  const disp = label ?? `${address.slice(0, 6)}…${address.slice(-4)}`;
  return (
    <span className="inline-flex items-center gap-2">
      <Copy value={address} display={disp} />
      {url && (
        <a href={url} target="_blank" rel="noreferrer noopener" className="text-[11px] text-fg-faint hover:text-violet-300">
          ↗
        </a>
      )}
    </span>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line-strong px-6 py-14 text-center">
      <div className="mb-4 grid h-10 w-10 place-items-center rounded-full border border-line-strong bg-ink-800">
        <span className="h-2 w-2 rounded-full bg-violet-500/70" />
      </div>
      <div className="text-[15px] font-medium text-fg">{title}</div>
      {children && <p className="mt-2 max-w-md text-[13px] leading-relaxed text-fg-muted">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("animate-pulse rounded-md bg-white/[0.04]", className)} />;
}

export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-2">
      {steps.map((s, i) => (
        <li key={s} className="flex items-center gap-2">
          <span
            className={cx(
              "grid h-6 w-6 place-items-center rounded-full border text-[11px] font-semibold tabular-nums transition-colors",
              i < current && "border-violet-500/40 bg-violet-500/15 text-violet-300",
              i === current && "border-violet-400 bg-violet-500 text-white",
              i > current && "border-line-strong text-fg-faint",
            )}
          >
            {i < current ? "✓" : i + 1}
          </span>
          <span className={cx("text-[13px]", i === current ? "text-fg" : "text-fg-faint")}>{s}</span>
          {i < steps.length - 1 && <span className="mx-1 hidden h-px w-6 bg-line-strong sm:block" />}
        </li>
      ))}
    </ol>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-lg border border-line-strong bg-ink-900 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            "h-8 rounded-md px-3 text-[13px] font-medium transition-colors duration-150",
            value === o.value ? "bg-ink-700 text-fg shadow-[0_1px_0_0_rgba(255,255,255,0.06)_inset]" : "text-fg-muted hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
