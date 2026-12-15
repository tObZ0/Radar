"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Width of an element, kept current with a ResizeObserver. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e!.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export interface ChartMarker {
  frame: number;
  severity: "info" | "warn" | "critical";
  title: string;
}

const LEFT = 56;
const RIGHT = 10;
const TOP = 8;
const BOTTOM_AXIS = 20;

/**
 * One series of the replay as a line + soft area. Frames up to the playhead
 * are drawn solid; the rest of the window stays faint so the reader sees where
 * the story is going without it being "revealed" yet. A single y-axis per
 * chart: price, liquidity and holders are separate small multiples sharing x.
 */
export function ReplayChart({
  label,
  values,
  playhead,
  hover,
  onHover,
  onSeek,
  format,
  axisFormat,
  xTicks,
  markers = [],
  height = 120,
  unavailable,
  testId,
}: {
  label: string;
  values: (number | null)[];
  playhead: number;
  hover: number | null;
  onHover: (i: number | null) => void;
  onSeek: (i: number) => void;
  format: (v: number) => string;
  axisFormat?: (v: number) => string;
  /** When set, the chart draws an x-axis with these labels. */
  xTicks?: { index: number; text: string }[];
  markers?: ChartMarker[];
  height?: number;
  unavailable?: string;
  testId?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const n = values.length;
  const axisH = xTicks ? BOTTOM_AXIS : 0;
  const plotW = Math.max(0, width - LEFT - RIGHT);
  const plotH = height - TOP - axisH;
  const max = useMemo(() => Math.max(0, ...values.filter((v): v is number => v != null && Number.isFinite(v))), [values]);
  const yMax = max > 0 ? max * 1.08 : 1;
  const x = (i: number) => LEFT + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => TOP + plotH - (v / yMax) * plotH;

  const paths = useMemo(() => {
    const build = (from: number, to: number) => {
      let line = "";
      let area = "";
      let run: [number, number][] = [];
      const flush = () => {
        if (!run.length) return;
        line += run.map(([px, py], k) => `${k ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join("");
        area += `M${run[0]![0].toFixed(1)},${(TOP + plotH).toFixed(1)}` + run.map(([px, py]) => `L${px.toFixed(1)},${py.toFixed(1)}`).join("") + `L${run.at(-1)![0].toFixed(1)},${(TOP + plotH).toFixed(1)}Z`;
        run = [];
      };
      for (let i = from; i <= to && i < n; i++) {
        const v = values[i];
        if (v == null || !Number.isFinite(v)) flush();
        else run.push([x(i), y(v)]);
      }
      flush();
      return { line, area };
    };
    return { past: build(0, playhead), future: build(playhead, n - 1) };
  }, [values, playhead, width, height, yMax]);

  const current = values[playhead];
  const hv = hover != null ? values[hover] : null;
  const pick = (clientX: number, el: Element) => {
    const r = el.getBoundingClientRect();
    const px = clientX - r.left - LEFT;
    if (n <= 1) return 0;
    return Math.min(n - 1, Math.max(0, Math.round((px / plotW) * (n - 1))));
  };

  return (
    <div className="relative" data-testid={testId}>
      <div className="mb-1 flex items-baseline justify-between gap-2 pl-14 pr-2.5">
        <span className="text-[11px] uppercase tracking-wider text-muted">{label}</span>
        <span className="num text-sm font-medium">{unavailable ? <span className="text-xs text-muted">{unavailable}</span> : current != null ? format(current) : "—"}</span>
      </div>
      <div ref={ref} className="relative w-full" style={{ height }}>
        {width > 0 && !unavailable && (
          <svg width={width} height={height} className="block select-none" role="img" aria-label={`${label} over the replay window`}>
            {[0, 0.5, 1].map((t) => (
              <g key={t}>
                <line x1={LEFT} x2={width - RIGHT} y1={y(yMax * t)} y2={y(yMax * t)} stroke="var(--chart-grid)" strokeWidth={1} />
                <text x={LEFT - 6} y={y(yMax * t) + 3} textAnchor="end" fontSize={10} fill="var(--muted)" className="tabular-nums">
                  {(axisFormat ?? format)(yMax * t)}
                </text>
              </g>
            ))}
            {markers
              .filter((m) => m.severity === "critical")
              .map((m, k) => (
                <line key={k} x1={x(m.frame)} x2={x(m.frame)} y1={TOP} y2={TOP + plotH} stroke="var(--danger)" strokeOpacity={0.45} strokeWidth={1} />
              ))}
            <path d={paths.future.line} fill="none" stroke="var(--primary)" strokeOpacity={0.28} strokeWidth={1.5} strokeLinejoin="round" />
            <path d={paths.past.area} fill="var(--primary)" fillOpacity={0.12} />
            <path d={paths.past.line} fill="none" stroke="var(--primary)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            <line x1={x(playhead)} x2={x(playhead)} y1={TOP} y2={TOP + plotH} stroke="var(--fg)" strokeWidth={1} />
            {current != null && <circle cx={x(playhead)} cy={y(current)} r={4} fill="var(--primary)" stroke="var(--surface)" strokeWidth={2} />}
            {hover != null && hover !== playhead && (
              <>
                <line x1={x(hover)} x2={x(hover)} y1={TOP} y2={TOP + plotH} stroke="var(--muted)" strokeWidth={1} strokeOpacity={0.6} />
                {hv != null && <circle cx={x(hover)} cy={y(hv)} r={3.5} fill="var(--surface)" stroke="var(--primary)" strokeWidth={2} />}
              </>
            )}
            {xTicks?.map((t) => (
              <text key={t.index} x={x(t.index)} y={height - 5} textAnchor={t.index === 0 ? "start" : t.index === n - 1 ? "end" : "middle"} fontSize={10} fill="var(--muted)" className="tabular-nums">
                {t.text}
              </text>
            ))}
            <rect
              x={LEFT}
              y={0}
              width={plotW}
              height={TOP + plotH}
              fill="transparent"
              className="cursor-crosshair"
              onMouseMove={(e) => onHover(pick(e.clientX, e.currentTarget.ownerSVGElement!))}
              onMouseLeave={() => onHover(null)}
              onClick={(e) => onSeek(pick(e.clientX, e.currentTarget.ownerSVGElement!))}
            />
          </svg>
        )}
        {unavailable && <div className={cn("flex h-full items-center justify-center rounded-md border border-border bg-surface-2/40 text-xs text-muted")}>Unavailable</div>}
        {hover != null && hv != null && width > 0 && !unavailable && (
          <div
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded border border-border bg-surface px-1.5 py-0.5 text-[11px] shadow-sm"
            style={{ left: Math.min(width - 50, Math.max(LEFT + 40, x(hover))) }}
          >
            <span className="num font-medium">{format(hv)}</span>
          </div>
        )}
      </div>
    </div>
  );
}
