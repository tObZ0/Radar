"use client";
import clsx from "clsx";
import { forwardRef } from "react";
import { Loader2 } from "lucide-react";

export const cx = clsx;

type BtnVariant = "primary" | "secondary" | "ghost" | "buy" | "sell" | "danger";
export const Button = forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md" | "lg"; loading?: boolean }>(
  function Button({ variant = "secondary", size = "md", loading, className, children, disabled, ...rest }, ref) {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cx(
          "inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 select-none",
          size === "sm" && "h-8 px-3 text-[13px]",
          size === "md" && "h-10 px-4 text-sm",
          size === "lg" && "h-12 px-6 text-[15px]",
          variant === "primary" && "bg-accent text-bg hover:bg-accent-strong",
          variant === "secondary" && "border border-line-2 bg-panel-2 text-fg hover:bg-panel-3",
          variant === "ghost" && "text-muted hover:bg-panel-2 hover:text-fg",
          variant === "buy" && "bg-buy text-bg hover:brightness-110",
          variant === "sell" && "bg-sell text-bg hover:brightness-110",
          variant === "danger" && "border border-sell/40 text-sell hover:bg-sell-soft",
          className,
        )}
        {...rest}
      >
        {loading && <Loader2 className="size-4 animate-spin" />}
        {children}
      </button>
    );
  },
);

export function Panel({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <section className={cx("rounded-xl border border-line bg-panel shadow-[var(--shadow-panel)]", className)} {...rest}>
      {children}
    </section>
  );
}

export function PanelHeader({ title, subtitle, right, className }: { title: React.ReactNode; subtitle?: React.ReactNode; right?: React.ReactNode; className?: string }) {
  return (
    <header className={cx("flex items-start justify-between gap-3 border-b border-line px-4 py-3", className)}>
      <div className="min-w-0">
        <h2 className="text-[13px] font-medium tracking-wide text-fg">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </header>
  );
}

type Tone = "neutral" | "accent" | "buy" | "sell" | "warn";
export function Badge({ tone = "neutral", children, className, title }: { tone?: Tone; children: React.ReactNode; className?: string; title?: string }) {
  return (
    <span
      title={title}
      className={cx(
        "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wider whitespace-nowrap",
        tone === "neutral" && "border-line-2 bg-panel-2 text-muted",
        tone === "accent" && "border-accent-line bg-accent-soft text-accent-strong",
        tone === "buy" && "border-buy/30 bg-buy-soft text-buy",
        tone === "sell" && "border-sell/30 bg-sell-soft text-sell",
        tone === "warn" && "border-warn/30 bg-warn-soft text-warn",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Stat({ label, value, hint, className }: { label: string; value: React.ReactNode; hint?: React.ReactNode; className?: string }) {
  return (
    <div className={cx("min-w-0", className)}>
      <div className="text-[11px] uppercase tracking-wider text-faint">{label}</div>
      <div className="num mt-1 truncate text-lg text-fg">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function KV({ k, v, mono = true }: { k: React.ReactNode; v: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-[13px]">
      <span className="text-muted">{k}</span>
      <span className={cx("min-w-0 truncate text-right text-fg", mono && "num")}>{v}</span>
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { suffix?: React.ReactNode; label?: string; hint?: React.ReactNode; error?: string | null }>(
  function Input({ suffix, label, hint, error, className, id, ...rest }, ref) {
    const inputId = id ?? rest.name;
    return (
      <label className="block" htmlFor={inputId}>
        {label && <span className="mb-1.5 flex items-center justify-between text-xs text-muted"><span>{label}</span>{hint && <span className="text-faint">{hint}</span>}</span>}
        <span className={cx("flex h-10 items-center rounded-md border bg-panel-2 px-3 transition-colors focus-within:border-accent-line", error ? "border-sell/50" : "border-line-2")}>
          <input ref={ref} id={inputId} className={cx("num w-full min-w-0 bg-transparent text-sm text-fg outline-none placeholder:text-faint", className)} autoComplete="off" {...rest} />
          {suffix && <span className="ml-2 shrink-0 text-xs text-muted">{suffix}</span>}
        </span>
        {error && <span className="mt-1 block text-xs text-sell">{error}</span>}
      </label>
    );
  },
);

export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode; tone?: "buy" | "sell" }[]; className?: string }) {
  return (
    <div role="tablist" className={cx("grid gap-1 rounded-lg border border-line bg-bg p-1", className)} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            type="button"
            onClick={() => onChange(o.value)}
            className={cx(
              "h-8 rounded-md text-[13px] font-medium transition-colors",
              !active && "text-muted hover:text-fg",
              active && !o.tone && "bg-panel-3 text-fg",
              active && o.tone === "buy" && "bg-buy-soft text-buy",
              active && o.tone === "sell" && "bg-sell-soft text-sell",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Empty({ icon, title, children, action, className }: { icon?: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cx("flex flex-col items-center justify-center px-6 py-10 text-center", className)}>
      {icon && <div className="mb-3 grid size-10 place-items-center rounded-full border border-line-2 bg-panel-2 text-muted">{icon}</div>}
      <div className="text-sm font-medium text-fg">{title}</div>
      {children && <div className="mt-1 max-w-sm text-[13px] leading-relaxed text-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("animate-pulse rounded bg-panel-3", className)} />;
}

export function Notice({ tone = "neutral", title, children, className }: { tone?: Tone; title?: string; children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cx(
        "rounded-lg border px-3.5 py-3 text-[13px] leading-relaxed",
        tone === "neutral" && "border-line-2 bg-panel-2 text-muted",
        tone === "accent" && "border-accent-line bg-accent-soft text-fg/90",
        tone === "warn" && "border-warn/30 bg-warn-soft text-fg/90",
        tone === "sell" && "border-sell/30 bg-sell-soft text-fg/90",
        tone === "buy" && "border-buy/30 bg-buy-soft text-fg/90",
        className,
      )}
    >
      {title && <div className="mb-0.5 font-medium text-fg">{title}</div>}
      {children}
    </div>
  );
}

export function Table({ head, children, className }: { head: React.ReactNode[]; children: React.ReactNode; className?: string }) {
  return (
    <div className={cx("overflow-x-auto", className)}>
      <table className="w-full min-w-[560px] text-[13px]">
        <thead>
          <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-faint">
            {head.map((h, i) => <th key={i} className="px-4 py-2 font-medium">{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export function PageHeader({ eyebrow, title, children, right }: { eyebrow?: string; title: string; children?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        {eyebrow && <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.18em] text-accent">{eyebrow}</div>}
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">{title}</h1>
        {children && <p className="mt-2 text-sm leading-relaxed text-muted">{children}</p>}
      </div>
      {right}
    </div>
  );
}
