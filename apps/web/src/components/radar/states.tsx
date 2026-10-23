"use client";
import { AlertTriangle, CircleSlash, Inbox, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { Measured } from "@/lib/client/api";

export function LoadingRows({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("space-y-2 p-4", className)} role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-6 w-full" />
      ))}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-muted" role="status">
      <Loader2 className="size-4 animate-spin" /> {label ?? "Loading…"}
    </span>
  );
}

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const e = error as { message?: string; code?: string; status?: number };
  return (
    <div className={cn("flex flex-col items-start gap-2 rounded-md border border-danger/30 bg-danger/5 p-4", className)} role="alert">
      <div className="flex items-center gap-2 text-sm font-medium text-danger">
        <AlertTriangle className="size-4" /> {e?.code === "RATE_LIMITED" ? "Rate limited" : "Could not load data"}
      </div>
      <p className="text-sm text-muted">{e?.message ?? "Unknown error"}</p>
      {e?.code && <p className="font-mono text-[11px] text-muted">code: {e.code}</p>}
      {onRetry && (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          <RefreshCw /> Retry
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ title, children, icon, className }: { title: string; children?: React.ReactNode; icon?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 px-6 py-10 text-center", className)}>
      <div className="text-muted">{icon ?? <Inbox className="size-6" />}</div>
      <p className="text-sm font-medium">{title}</p>
      {children && <div className="max-w-md text-xs text-muted">{children}</div>}
    </div>
  );
}

/** Renders "Unavailable" with the reason instead of a fabricated value. */
export function Unavailable({ reason, compact }: { reason: string; compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 text-muted" title={reason}>
      <CircleSlash className="size-3.5" />
      <span className="text-xs">{compact ? "Unavailable" : reason || "Unavailable"}</span>
    </span>
  );
}

export function MeasuredValue<T>({ m, render, compact = true }: { m: Measured<T> | undefined; render: (v: T) => React.ReactNode; compact?: boolean }) {
  if (!m) return <span className="text-muted">—</span>;
  if (!m.available) return <Unavailable reason={m.reason} compact={compact} />;
  return <span title={`Source: ${m.source}`}>{render(m.value)}</span>;
}

export function Stat({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] uppercase tracking-wider text-muted" title={hint}>
        {label}
      </div>
      <div className="num mt-1 truncate text-lg font-semibold">{children}</div>
    </div>
  );
}
