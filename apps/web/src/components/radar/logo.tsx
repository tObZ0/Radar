import { cn } from "@/lib/utils";

export function RadarIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={cn("size-7", className)} aria-hidden>
      <circle cx="32" cy="32" r="22" stroke="var(--primary)" strokeWidth="3" opacity=".45" />
      <circle cx="32" cy="32" r="14" stroke="var(--primary)" strokeWidth="3" opacity=".7" />
      <circle cx="32" cy="32" r="6" stroke="var(--primary)" strokeWidth="3" />
      <path d="M32 32 L32 10 A22 22 0 0 1 51.05 21 Z" fill="var(--primary)" opacity=".22" />
      <path d="M32 32 L51.05 21" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <circle cx="43" cy="18.5" r="3.2" fill="currentColor" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-fg", className)}>
      <RadarIcon />
      <svg viewBox="0 0 156 32" className="h-[15px] w-auto" fill="none" aria-label="RADAR">
        <g stroke="currentColor" strokeWidth="5" strokeLinecap="square">
          <path d="M2 30 V2 H16 a7 7 0 0 1 0 14 H2 M14 16 L22 30" />
          <path d="M36 30 L45 2 L54 30 M39.5 21 H50.5" />
          <path d="M68 2 V30 H76 a14 14 0 0 0 0 -28 Z" />
          <path d="M100 30 L109 2 L118 30 M103.5 21 H114.5" />
          <path d="M132 30 V2 H146 a7 7 0 0 1 0 14 H132 M144 16 L152 30" />
        </g>
      </svg>
    </span>
  );
}
