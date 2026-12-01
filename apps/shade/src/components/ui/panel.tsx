import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Panel({ className, raised, ...props }: HTMLAttributes<HTMLDivElement> & { raised?: boolean }) {
  return <div className={cn(raised ? "surface-raised" : "surface", "relative", className)} {...props} />;
}

export function PanelHeader({ title, description, action, eyebrow, className }: { title: ReactNode; description?: ReactNode; action?: ReactNode; eyebrow?: string; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-4 px-6 pt-6", className)}>
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
        <h2 className="text-[15px] font-medium tracking-tight text-bone">{title}</h2>
        {description && <p className="mt-1 text-sm leading-relaxed text-mist">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function PanelBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-6", className)} {...props} />;
}

export function Divider({ className }: { className?: string }) {
  return <div className={cn("h-px bg-line", className)} />;
}

export function Stat({ label, value, hint, className }: { label: string; value: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="eyebrow">{label}</div>
      <div className="mt-2 truncate font-display text-3xl leading-none text-bone tabular">{value}</div>
      {hint && <div className="mt-2 text-xs text-mist">{hint}</div>}
    </div>
  );
}
