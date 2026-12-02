"use client";
import { forwardRef, useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/format";

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" | "lg"; loading?: boolean };
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button(
  { variant = "secondary", size = "md", loading, className, children, disabled, ...rest }, ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-all duration-150 select-none whitespace-nowrap",
        "disabled:cursor-not-allowed disabled:opacity-45",
        size === "sm" && "h-8 px-3 text-[13px]",
        size === "md" && "h-9 px-4 text-sm",
        size === "lg" && "h-11 px-5 text-sm",
        variant === "primary" && "bg-lime text-black hover:bg-[#d4f86a] active:bg-lime-dim shadow-[0_0_0_1px_rgb(197_240_74/0.4),0_6px_20px_-8px_rgb(197_240_74/0.45)]",
        variant === "secondary" && "bg-surface-2 text-fg border border-line hover:border-line-strong hover:bg-surface-3",
        variant === "ghost" && "text-muted hover:text-fg hover:bg-surface-2",
        variant === "danger" && "bg-danger/10 text-danger border border-danger/30 hover:bg-danger/15",
        className,
      )}
      {...rest}
    >
      {loading && <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {children}
    </button>
  );
});

export function Card({ className, children, ...rest }: { className?: string; children: ReactNode } & React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-xl border border-line bg-surface shadow-card", className)} {...rest}>{children}</div>;
}

export function CardHeader({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
      <div>
        <h3 className="text-sm font-medium text-fg">{title}</h3>
        {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

const tones = {
  lime: "text-lime bg-lime/10 border-lime/25",
  muted: "text-muted bg-surface-2 border-line",
  warn: "text-warn bg-warn/10 border-warn/25",
  danger: "text-danger bg-danger/10 border-danger/25",
  info: "text-info bg-info/10 border-info/25",
};
export function Badge({ tone = "muted", children, dot, className }: { tone?: keyof typeof tones; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-none tracking-wide", tones[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function Progress({ value, soft, className }: { value: number; soft?: number; className?: string }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className={cn("relative h-1.5 w-full overflow-hidden rounded-full bg-surface-3", className)}>
      <div className="h-full rounded-full bg-lime transition-[width] duration-700" style={{ width: `${v * 100}%` }} />
      {soft !== undefined && soft > 0 && soft < 1 && (
        <div className="absolute top-0 h-full w-px bg-fg/50" style={{ left: `${soft * 100}%` }} title="Soft cap" />
      )}
    </div>
  );
}

export function Stat({ label, value, sub, className }: { label: ReactNode; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="text-[11px] uppercase tracking-[0.08em] text-faint">{label}</div>
      <div className="num mt-1 truncate text-[15px] font-medium text-fg">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { suffix?: ReactNode; invalid?: boolean }>(
  function Input({ className, suffix, invalid, ...rest }, ref) {
    return (
      <div className={cn("flex h-10 items-center rounded-lg border bg-bg px-3 transition-colors focus-within:border-lime/50", invalid ? "border-danger/60" : "border-line hover:border-line-strong", className)}>
        <input ref={ref} className="num h-full w-full min-w-0 bg-transparent text-sm text-fg outline-none placeholder:text-faint" {...rest} />
        {suffix && <span className="ml-2 shrink-0 text-xs text-muted">{suffix}</span>}
      </div>
    );
  },
);

export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-xs font-medium text-muted">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-danger">{error}</span> : hint ? <span className="mt-1 block text-xs text-faint">{hint}</span> : null}
    </label>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string }) {
  return (
    <div className={cn("inline-flex rounded-lg border border-line bg-surface p-0.5", className)}>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={cn("h-7 rounded-md px-3 text-[13px] transition-colors", value === o.value ? "bg-surface-3 text-fg shadow-sm" : "text-muted hover:text-fg")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, children, width = "max-w-md" }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; width?: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4" role="dialog" aria-modal>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px]" onClick={onClose} />
      <div className={cn("relative w-full animate-fade rounded-t-2xl border border-line bg-surface shadow-2xl sm:rounded-2xl", width)}>
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-sm font-medium">{title}</h2>
          <button onClick={onClose} className="rounded-md p-1 text-muted hover:bg-surface-2 hover:text-fg" aria-label="Close"><X className="size-4" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Empty({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {icon && <div className="mb-3 rounded-xl border border-line bg-surface-2 p-3 text-muted">{icon}</div>}
      <div className="text-sm font-medium">{title}</div>
      {body && <div className="mt-1 max-w-sm text-sm text-muted">{body}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function TokenMark({ symbol, hue, size = 36, className }: { symbol: string; hue: number; size?: number; className?: string }) {
  return (
    <div
      className={cn("grid shrink-0 place-items-center rounded-lg border font-semibold tracking-tight", className)}
      style={{
        width: size, height: size, fontSize: size * 0.34,
        background: `linear-gradient(145deg, hsl(${hue} 45% 16%), hsl(${hue} 30% 9%))`,
        borderColor: `hsl(${hue} 40% 24%)`, color: `hsl(${hue} 80% 78%)`,
      }}
    >
      {symbol.slice(0, 2)}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-surface-2", className)} />;
}

export function DemoTag({ className }: { className?: string }) {
  return <Badge tone="warn" className={className}>DEMO DATA</Badge>;
}
