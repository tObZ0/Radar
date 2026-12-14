"use client";
import Link from "next/link";
import { forwardRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { AlertTriangle, Check, Copy, Info, Loader2, PlugZap } from "lucide-react";
import { cn } from "@/lib/cn";
import { ApiError } from "@/lib/client";

type BtnVariant = "primary" | "secondary" | "ghost" | "danger";
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md"; loading?: boolean }>(
  function Button({ variant = "secondary", size = "md", loading, className, children, disabled, ...p }, ref) {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
          size === "sm" ? "h-7 px-2.5 text-xs" : "h-9 px-3.5 text-sm",
          variant === "primary" && "bg-accent text-accent-ink hover:bg-accent-strong",
          variant === "secondary" && "bg-raised text-ink shadow-[inset_0_0_0_1px_var(--color-line-strong)] hover:bg-hover",
          variant === "ghost" && "text-muted hover:bg-hover hover:text-ink",
          variant === "danger" && "text-down shadow-[inset_0_0_0_1px_var(--color-line-strong)] hover:bg-down/10",
          className,
        )}
        {...p}
      >
        {loading && <Loader2 className="size-3.5 animate-spin" />}
        {children}
      </button>
    );
  },
);

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return (
    <input
      ref={ref}
      className={cn("h-9 w-full rounded-md bg-bg px-3 text-sm text-ink shadow-[inset_0_0_0_1px_var(--color-line-strong)] placeholder:text-faint focus:shadow-[inset_0_0_0_1px_var(--color-accent)] focus:outline-none", className)}
      {...p}
    />
  );
});

export function Select({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn("h-9 rounded-md bg-bg px-2.5 text-sm text-ink shadow-[inset_0_0_0_1px_var(--color-line-strong)] focus:outline-none", className)} {...p}>
      {children}
    </select>
  );
}

export function Card({ title, sub, action, children, className, bodyClass, id }: { title?: ReactNode; sub?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClass?: string; id?: string }) {
  return (
    <section id={id} className={cn("card flex min-w-0 flex-col", className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-4 pt-3.5 pb-2.5">
          <div className="min-w-0 flex-1 basis-52">
            {title && <h2 className="text-[13px] font-medium tracking-tight text-ink">{title}</h2>}
            {sub && <p className="mt-0.5 text-xs text-faint">{sub}</p>}
          </div>
          {action && <div className="flex flex-wrap items-center gap-1.5">{action}</div>}
        </header>
      )}
      <div className={cn("min-w-0 flex-1 px-4 pb-4", !title && !action && "pt-4", bodyClass)}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, sub, hint }: { label: string; value: ReactNode; sub?: ReactNode; hint?: string }) {
  return (
    <div className="min-w-0" title={hint}>
      <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-faint">{label}</div>
      <div className="tnum mt-1 truncate text-xl font-semibold tracking-tight text-ink">{value}</div>
      {sub && <div className="tnum mt-0.5 truncate text-xs text-muted">{sub}</div>}
    </div>
  );
}

export function Badge({ children, tone = "neutral", className, title }: { children: ReactNode; tone?: "neutral" | "accent" | "up" | "down" | "warn" | "info"; className?: string; title?: string }) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium leading-none",
        tone === "neutral" && "bg-hover text-muted",
        tone === "accent" && "bg-accent/12 text-accent",
        tone === "up" && "bg-up/10 text-up",
        tone === "down" && "bg-down/10 text-down",
        tone === "warn" && "bg-warn/10 text-warn",
        tone === "info" && "bg-info/10 text-info",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded bg-hover/70", className)} />;
}

export function Rows({ n = 5, className }: { n?: number; className?: string }) {
  return (
    <div className={cn("space-y-2", className)}>
      {Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-7 w-full" />)}
    </div>
  );
}

export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-8 text-center">
      <div className="text-faint">{icon ?? <Info className="size-5" />}</div>
      <div className="text-sm font-medium text-muted">{title}</div>
      {children && <div className="max-w-md text-xs leading-relaxed text-faint">{children}</div>}
    </div>
  );
}

/** Explicit "this integration/data is unavailable" state. Never replaced by placeholder numbers. */
export function Unavailable({ title = "Data unavailable", children }: { title?: string; children?: ReactNode }) {
  return <Empty title={title} icon={<PlugZap className="size-5" />}>{children}</Empty>;
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const msg = error instanceof ApiError ? error.message : "Could not load this data.";
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
      <AlertTriangle className="size-5 text-down" />
      <div className="text-sm text-muted">{msg}</div>
      {retry && <Button size="sm" onClick={retry}>Retry</Button>}
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, size = "md" }: { value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void; size?: "sm" | "md" }) {
  return (
    <div role="tablist" className="inline-flex rounded-md bg-bg p-0.5 shadow-[inset_0_0_0_1px_var(--color-line)]">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn("rounded px-2.5 font-medium transition-colors", size === "sm" ? "h-6 text-[11px]" : "h-7 text-xs", o.value === value ? "bg-raised text-ink shadow-[inset_0_0_0_1px_var(--color-line-strong)]" : "text-faint hover:text-muted")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function CopyButton({ text, className }: { text: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label="Copy"
      className={cn("text-faint transition-colors hover:text-ink", className)}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        });
      }}
    >
      {done ? <Check className="size-3.5 text-up" /> : <Copy className="size-3.5" />}
    </button>
  );
}

/** A table that scrolls horizontally on small screens. */
export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="-mx-4 overflow-x-auto">
      <table className={cn("w-full min-w-max border-collapse text-[13px]", className)}>{children}</table>
    </div>
  );
}
export function Th({ children, className, right }: { children?: ReactNode; className?: string; right?: boolean }) {
  return <th className={cn("border-b border-line px-4 py-2 text-[11px] font-medium uppercase tracking-[0.06em] text-faint", right ? "text-right" : "text-left", className)}>{children}</th>;
}
export function Td({ children, className, right, mono, title }: { children?: ReactNode; className?: string; right?: boolean; mono?: boolean; title?: string }) {
  return <td title={title} className={cn("border-b border-line/60 px-4 py-2 align-middle", right && "tnum text-right", mono && "font-mono text-xs", className)}>{children}</td>;
}

export function PageHeader({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-ink">{title}</h1>
        {sub && <p className="mt-1 max-w-3xl text-sm text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function TextLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return <Link href={href} className={cn("text-ink decoration-line-strong underline-offset-2 hover:text-accent hover:underline", className)}>{children}</Link>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-faint">{hint}</span>}
    </label>
  );
}
