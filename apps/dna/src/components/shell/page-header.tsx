import { cn } from "@/lib/utils";

export function PageHeader({ title, subtitle, right, className }: { title: React.ReactNode; subtitle?: React.ReactNode; right?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-4 flex flex-wrap items-end justify-between gap-3", className)}>
      <div className="min-w-0">
        <h1 className="text-[18px] font-semibold tracking-tight text-fg">{title}</h1>
        {subtitle ? <p className="mt-0.5 max-w-3xl text-[12.5px] text-muted">{subtitle}</p> : null}
      </div>
      {right ? <div className="flex items-center gap-2">{right}</div> : null}
    </div>
  );
}
