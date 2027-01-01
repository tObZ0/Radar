import { CircleAlert, CircleCheck, CircleX, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("min-w-0 rounded-2xl border border-border bg-surface p-5 sm:p-6", className)}>{children}</section>;
}

const tones = {
  valid: { icon: CircleCheck, box: "border-ice/50 bg-ice/8", fg: "text-ice" },
  invalid: { icon: CircleX, box: "border-danger/50 bg-danger/8", fg: "text-danger" },
  error: { icon: CircleAlert, box: "border-danger/50 bg-danger/8", fg: "text-danger" },
  warn: { icon: TriangleAlert, box: "border-warn/40 bg-warn/7", fg: "text-warn" },
  info: { icon: Info, box: "border-border-strong/60 bg-surface-2", fg: "text-muted" },
} as const;

export type Tone = keyof typeof tones;

export function Notice({ tone, title, children, live }: { tone: Tone; title?: ReactNode; children?: ReactNode; live?: boolean }) {
  const t = tones[tone];
  return (
    <div role={live ? (tone === "error" ? "alert" : "status") : undefined} data-tone={tone} className={cn("flex gap-3 rounded-xl border p-4 text-sm leading-6", t.box)}>
      <t.icon className={cn("mt-0.5 size-5 shrink-0", t.fg)} aria-hidden="true" />
      <div className="min-w-0 space-y-1">
        {title && <p className={cn("font-semibold", tone === "info" ? "text-fg" : t.fg)}>{title}</p>}
        {children && <div className="text-muted">{children}</div>}
      </div>
    </div>
  );
}

export function Facts({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="divide-y divide-border text-sm">
      {rows.map(([k, v], i) => (
        <div key={i} className="grid gap-x-4 gap-y-0.5 py-2.5 sm:grid-cols-[11rem_1fr]">
          <dt className="text-muted">{k}</dt>
          <dd className="min-w-0 font-mono text-[13px] leading-6 break-all">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
