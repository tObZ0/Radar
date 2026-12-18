"use client";
import { useState } from "react";

/** Per-block columns (single hue) with a hover readout. Gaps in indexing are drawn as gaps. */
export function BlockBars({ rows, label }: { rows: { height: number; value: number; note?: string }[]; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!rows.length) return <div className="text-sm text-stone">No activity in indexed blocks.</div>;
  const min = rows[0]!.height;
  const max = rows[rows.length - 1]!.height;
  const span = max - min + 1;
  const peak = Math.max(1, ...rows.map((r) => r.value));
  const sel = hover !== null ? rows[hover]! : rows[rows.length - 1]!;
  return (
    <figure aria-label={label}>
      <div className="mb-2 flex items-baseline justify-between text-xs text-stone">
        <span>
          Block <span className="tnum font-mono text-ink">{sel.height.toLocaleString("en-US")}</span> · <span className="tnum font-mono text-ink">{sel.value.toLocaleString("en-US")}</span> {sel.note ?? ""}
        </span>
        <span className="tnum font-mono">peak {peak.toLocaleString("en-US")}</span>
      </div>
      <div className="relative flex h-28 items-end gap-[2px] border-b border-rule" onMouseLeave={() => setHover(null)}>
        {Array.from({ length: Math.min(span, 240) }, (_, i) => {
          const h = max - Math.min(span, 240) + 1 + i;
          const idx = rows.findIndex((r) => r.height === h);
          const r = idx >= 0 ? rows[idx]! : null;
          return (
            <div key={h} className="flex h-full flex-1 items-end" onMouseEnter={() => idx >= 0 && setHover(idx)}>
              {r && <div className={`w-full rounded-t-[3px] ${hover === idx ? "bg-bronze" : "bg-bronze/70"}`} style={{ height: `${Math.max(3, (r.value / peak) * 100)}%` }} />}
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between font-mono text-[11px] text-stone">
        <span>{Math.max(min, max - 239).toLocaleString("en-US")}</span>
        <span>{max.toLocaleString("en-US")}</span>
      </div>
    </figure>
  );
}
