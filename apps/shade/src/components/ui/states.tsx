import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Spinner({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("size-4 animate-spin", className)} aria-hidden>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-white/[0.05]", className)} />;
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {icon && <div className="mb-5 grid size-12 place-items-center rounded-2xl bg-charcoal text-silver shadow-[var(--shadow-panel)]">{icon}</div>}
      <h3 className="font-display text-2xl text-bone">{title}</h3>
      {children && <div className="mt-2 max-w-sm text-sm leading-relaxed text-mist">{children}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

type Tone = "neutral" | "ok" | "warn" | "bad";
const tones: Record<Tone, string> = {
  neutral: "bg-white/[0.03] text-silver shadow-[inset_0_0_0_1px_rgb(235_235_240/0.08)]",
  ok: "bg-ok/[0.06] text-ok shadow-[inset_0_0_0_1px_rgb(185_220_196/0.18)]",
  warn: "bg-warn/[0.06] text-warn shadow-[inset_0_0_0_1px_rgb(230_211_163/0.2)]",
  bad: "bg-bad/[0.07] text-bad shadow-[inset_0_0_0_1px_rgb(232_176_174/0.22)]",
};

export function Notice({ tone = "neutral", title, children, icon, className }: { tone?: Tone; title?: string; children?: ReactNode; icon?: ReactNode; className?: string }) {
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={cn("flex gap-3 rounded-xl px-4 py-3 text-sm leading-relaxed", tones[tone], className)}>
      {icon && <div className="mt-0.5 shrink-0">{icon}</div>}
      <div className="min-w-0">
        {title && <div className="font-medium">{title}</div>}
        {children && <div className={cn(title && "mt-0.5", "opacity-85")}>{children}</div>}
      </div>
    </div>
  );
}

export function Badge({ tone = "neutral", children, dot, className }: { tone?: Tone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] leading-none tracking-wide", tones[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
