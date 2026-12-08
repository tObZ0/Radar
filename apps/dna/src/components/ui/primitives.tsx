"use client";
import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/* Button ─────────────────────────────────────────────────────────── */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-accent text-white hover:bg-accent-strong",
        secondary: "border border-line-strong bg-elevated text-fg hover:bg-hover",
        ghost: "text-fg-2 hover:bg-hover hover:text-fg",
        outline: "border border-line text-fg-2 hover:border-line-strong hover:text-fg",
        danger: "border border-down/30 text-down hover:bg-down-soft",
      },
      size: { sm: "h-7 px-2.5 text-xs", md: "h-8 px-3 text-[13px]", icon: "h-7 w-7" },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild, ...props }, ref) => {
  const C = asChild ? Slot : "button";
  return <C ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
});
Button.displayName = "Button";

/* Badge ──────────────────────────────────────────────────────────── */
const badgeVariants = cva("inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-px text-[11px] font-medium leading-4 whitespace-nowrap", {
  variants: {
    tone: {
      neutral: "border-line-strong bg-elevated text-fg-2",
      accent: "border-accent/25 bg-accent-soft text-accent",
      violet: "border-violet/25 bg-violet-soft text-violet",
      up: "border-up/25 bg-up-soft text-up",
      down: "border-down/25 bg-down-soft text-down",
      warn: "border-warn/25 bg-warn-soft text-warn",
      demo: "border-demo/30 bg-demo/10 text-demo",
    },
  },
  defaultVariants: { tone: "neutral" },
});
export function Badge({ className, tone, ...p }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...p} />;
}

/* Panel ──────────────────────────────────────────────────────────── */
export function Panel({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) {
  return <section className={cn("panel", className)} {...p} />;
}
export function PanelHeader({ title, subtitle, right, className }: { title: React.ReactNode; subtitle?: React.ReactNode; right?: React.ReactNode; className?: string }) {
  return (
    <header className={cn("flex items-start justify-between gap-3 border-b border-line px-4 py-2.5", className)}>
      <div className="min-w-0">
        <h2 className="text-[13px] font-medium text-fg">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-xs text-muted">{subtitle}</p> : null}
      </div>
      {right ? <div className="flex shrink-0 items-center gap-2">{right}</div> : null}
    </header>
  );
}

/* Inputs ─────────────────────────────────────────────────────────── */
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn("h-8 w-full rounded-md border border-line bg-panel-2 px-2.5 text-[13px] text-fg placeholder:text-faint focus:border-accent/60 focus:outline-none", className)} {...p} />
));
Input.displayName = "Input";

export function Select({ className, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn("h-8 rounded-md border border-line bg-panel-2 px-2 text-[13px] text-fg focus:border-accent/60 focus:outline-none", className)} {...p}>
      {children}
    </select>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className, size = "md" }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; className?: string; size?: "sm" | "md" }) {
  return (
    <div role="radiogroup" className={cn("inline-flex rounded-md border border-line bg-panel-2 p-0.5", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn("rounded-[4px] px-2.5 font-medium text-muted transition-colors hover:text-fg", size === "sm" ? "h-6 text-[11px]" : "h-7 text-xs", value === o.value && "bg-elevated text-fg shadow-[inset_0_0_0_1px_var(--line-strong)]")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* Tooltip ────────────────────────────────────────────────────────── */
export function Tip({ content, children, side = "top" }: { content: React.ReactNode; children: React.ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <TooltipPrimitive.Root delayDuration={150}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content side={side} sideOffset={6} className="z-50 max-w-xs rounded-md border border-line-strong bg-elevated px-2.5 py-1.5 text-xs text-fg-2 shadow-lg">
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
export const TipProvider = TooltipPrimitive.Provider;

/* Misc ───────────────────────────────────────────────────────────── */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-md", className)} />;
}

export function Empty({ icon, title, children, action, className }: { icon?: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 px-6 py-10 text-center", className)}>
      {icon ? <div className="text-faint [&_svg]:size-5">{icon}</div> : null}
      <p className="text-[13px] font-medium text-fg-2">{title}</p>
      {children ? <div className="max-w-md text-xs text-muted">{children}</div> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function Stat({ label, value, sub, className, tone, hint }: { label: string; value: React.ReactNode; sub?: React.ReactNode; className?: string; tone?: string; hint?: React.ReactNode }) {
  const body = (
    <div className={cn("min-w-0", className)}>
      <div className="label-caps truncate">{label}</div>
      <div className={cn("num mt-1 truncate text-lg font-medium leading-6 text-fg", tone)}>{value}</div>
      {sub ? <div className="mt-0.5 truncate text-[11px] text-muted">{sub}</div> : null}
    </div>
  );
  return hint ? (
    <Tip content={hint}>
      <div className="cursor-help">{body}</div>
    </Tip>
  ) : (
    body
  );
}

export function Meter({ value, className, tone = "bg-accent" }: { value: number | null; className?: string; tone?: string }) {
  return (
    <div className={cn("h-1 w-full overflow-hidden rounded-full bg-line", className)}>
      {value !== null ? <div className={cn("h-full rounded-full", tone)} style={{ width: `${Math.max(2, Math.min(100, value))}%` }} /> : null}
    </div>
  );
}

export function ErrorNote({ error, className }: { error: { message: string; code?: string } | null | undefined; className?: string }) {
  if (!error) return null;
  return (
    <div role="alert" className={cn("rounded-md border border-down/25 bg-down-soft px-3 py-2 text-xs text-down", className)}>
      {error.message}
      {error.code ? <span className="ml-2 font-mono text-[10px] opacity-70">{error.code}</span> : null}
    </div>
  );
}

export function Table({ className, ...p }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto">
      <table className={cn("w-full border-collapse text-[12.5px] [&_td]:border-t [&_td]:border-line [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-[10.5px] [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-[0.07em] [&_th]:text-muted [&_tbody_tr:hover]:bg-hover/50", className)} {...p} />
    </div>
  );
}
