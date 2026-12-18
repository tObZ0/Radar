"use client";
import { useMemo, useState } from "react";

/** Single-series line with a hover crosshair and value readout. */
export function Sparkline({ points, height = 72, unit = "", label }: { points: { t: string; v: number }[]; height?: number; unit?: string; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 600;
  const pad = 4;
  const { path, area, xs, ys, min, max } = useMemo(() => {
    const vals = points.map((p) => p.v);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const xs = points.map((_, i) => pad + (i / Math.max(1, points.length - 1)) * (W - pad * 2));
    const ys = points.map((p) => pad + (1 - (p.v - min) / span) * (height - pad * 2));
    const path = xs.map((x, i) => `${i ? "L" : "M"}${x.toFixed(1)},${ys[i]!.toFixed(1)}`).join("");
    const area = `${path}L${xs[xs.length - 1]},${height}L${xs[0]},${height}Z`;
    return { path, area, xs, ys, min, max };
  }, [points, height]);
  if (points.length < 2) return <div className="flex h-[72px] items-center text-sm text-stone">Not enough snapshots yet. Scribe records one each minute.</div>;
  const h = hover ?? points.length - 1;
  return (
    <figure className="relative" aria-label={label}>
      <div className="mb-2 flex items-baseline justify-between text-xs text-stone">
        <span>
          <span className="tnum font-mono text-[13px] text-ink">
            {points[h]!.v}
            {unit}
          </span>{" "}
          · {new Date(points[h]!.t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC
        </span>
        <span className="tnum font-mono">
          range {min}–{max}
          {unit}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${height}`}
        preserveAspectRatio="none"
        className="h-[72px] w-full cursor-crosshair overflow-visible"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - r.left) / r.width) * W;
          let best = 0;
          xs.forEach((xx, i) => Math.abs(xx - x) < Math.abs(xs[best]! - x) && (best = i));
          setHover(best);
        }}
        onMouseLeave={() => setHover(null)}
      >
        <path d={area} fill="var(--bronze)" opacity="0.07" />
        <path d={path} fill="none" stroke="var(--bronze)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        <line x1={xs[h]} x2={xs[h]} y1={0} y2={height} stroke="var(--rule-strong)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <circle cx={xs[h]} cy={ys[h]} r="4" fill="var(--bronze)" stroke="var(--paper-raised)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
    </figure>
  );
}
