import Link from "next/link";
import { cn, fmtInt } from "@/lib/utils";

/** Ranked single-hue bars (magnitude). Every row shows its number, so color is never the only carrier. */
export function BarList({ items, className }: { items: { label: React.ReactNode; value: number; href?: string; note?: string }[]; className?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className={cn("space-y-2.5", className)}>
      {items.map((it, i) => {
        const row = (
          <>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-ink">{it.label}</span>
              <span className="tnum shrink-0 font-mono text-[12px] text-ink-2">
                {fmtInt(it.value)}
                {it.note && <span className="ml-1.5 text-stone">{it.note}</span>}
              </span>
            </div>
            <div className="h-[6px] w-full overflow-hidden rounded-full bg-sunk">
              <div className="h-full rounded-full bg-bronze/80 transition-[width] duration-700 ease-out group-hover:bg-bronze" style={{ width: `${Math.max(2, (it.value / max) * 100)}%` }} />
            </div>
          </>
        );
        return (
          <li key={i} className="group">
            {it.href ? (
              <Link href={it.href} className="block rounded-md outline-offset-4">
                {row}
              </Link>
            ) : (
              row
            )}
          </li>
        );
      })}
    </ul>
  );
}
