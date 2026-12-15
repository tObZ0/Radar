"use client";
import { useEffect, useRef, useState } from "react";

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

export interface TraceMarker {
  n: number;
  frame: number;
  severity: "info" | "warn" | "critical";
  title: string;
}

const PAD_X = 12;
const PIN_ROW = 12;

/**
 * One series of the replay as a single line. The part up to the playhead is
 * drawn in ink; from the first critical moment on (`redFrom`) the ink turns
 * red. The rest of the window stays as a faint trace. Pointer down / drag on
 * the line scrubs. With `markers`, numbered moment pins ride above the line.
 */
export function Trace({
  values,
  playhead,
  onSeek,
  hover,
  onHover,
  height,
  redFrom,
  markers,
  activeMarker,
  format,
  label,
  fill = false,
  testId,
}: {
  values: (number | null)[];
  playhead: number;
  onSeek: (i: number) => void;
  hover: number | null;
  onHover: (i: number | null) => void;
  height: number;
  redFrom: number | null;
  markers?: TraceMarker[];
  activeMarker?: number | null;
  format: (v: number) => string;
  label: string;
  fill?: boolean;
  testId?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const n = values.length;
  const top = markers ? 34 : 4;
  const plotH = height - top - 4;
  let max = 0;
  for (const v of values) if (v != null && Number.isFinite(v) && v > max) max = v;
  const yMax = max > 0 ? max * 1.04 : 1;
  const x = (i: number) => PAD_X + (n <= 1 ? (width - 2 * PAD_X) / 2 : (i / (n - 1)) * (width - 2 * PAD_X));
  const y = (v: number) => top + plotH - (v / yMax) * plotH;
  const base = top + plotH;

  const path = (from: number, to: number, area: boolean) => {
    let d = "";
    let run: [number, number][] = [];
    const flush = () => {
      if (!run.length) return;
      if (area) d += `M${run[0]![0].toFixed(1)},${base}` + run.map(([a, b]) => `L${a.toFixed(1)},${b.toFixed(1)}`).join("") + `L${run.at(-1)![0].toFixed(1)},${base}Z`;
      else d += run.map(([a, b], k) => `${k ? "L" : "M"}${a.toFixed(1)},${b.toFixed(1)}`).join("");
      run = [];
    };
    for (let i = Math.max(0, from); i <= to && i < n; i++) {
      const v = values[i];
      if (v == null || !Number.isFinite(v)) flush();
      else run.push([x(i), y(v)]);
    }
    flush();
    return d;
  };

  const red = redFrom != null && redFrom <= playhead ? redFrom : null;
  const inkEnd = red ?? playhead;
  const pick = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    if (n <= 1) return 0;
    return Math.min(n - 1, Math.max(0, Math.round(((clientX - r.left - PAD_X) / (r.width - 2 * PAD_X)) * (n - 1))));
  };

  // Pins sit in a row above the plot, each as close to its frame as possible
  // without overlapping: push right past neighbours, then pull back from the right edge.
  const pins: { m: TraceMarker; cx: number }[] = [];
  if (markers?.length && width) {
    const left = PAD_X + 9;
    const right = width - PAD_X - 9;
    const gap = Math.min(20, (right - left) / Math.max(1, markers.length - 1));
    const cxs = markers.map((m) => Math.min(right, Math.max(left, x(m.frame))));
    for (let i = 1; i < cxs.length; i++) cxs[i] = Math.max(cxs[i]!, cxs[i - 1]! + gap);
    cxs[cxs.length - 1] = Math.min(cxs.at(-1)!, right);
    for (let i = cxs.length - 2; i >= 0; i--) cxs[i] = Math.min(cxs[i]!, cxs[i + 1]! - gap);
    markers.forEach((m, i) => pins.push({ m, cx: cxs[i]! }));
  }

  const hv = hover != null ? values[hover] : null;
  const cur = values[playhead];
  const ink = red != null ? "var(--danger)" : "var(--fg)";

  return (
    <div
      ref={ref}
      className="relative w-full cursor-ew-resize touch-none select-none"
      style={{ height }}
      data-testid={testId}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onSeek(pick(e.clientX));
      }}
      onPointerMove={(e) => {
        if (e.buttons & 1) onSeek(pick(e.clientX));
        else onHover(pick(e.clientX));
      }}
      onPointerLeave={() => onHover(null)}
    >
      {width > 0 && (
        <svg width={width} height={height} className="block overflow-visible" role="img" aria-label={label}>
          <line x1={PAD_X} x2={width - PAD_X} y1={base} y2={base} stroke="var(--border)" strokeWidth={1} />
          <path d={path(0, n - 1, false)} fill="none" stroke="var(--fg)" strokeOpacity={0.13} strokeWidth={1.25} strokeLinejoin="round" />
          {fill && <path d={path(0, playhead, true)} fill="var(--fg)" fillOpacity={0.06} />}
          <path d={path(0, inkEnd, false)} fill="none" stroke="var(--fg)" strokeWidth={fill ? 1.5 : 2} strokeLinejoin="round" strokeLinecap="round" />
          {red != null && <path d={path(red, playhead, false)} fill="none" stroke="var(--danger)" strokeWidth={fill ? 1.5 : 2} strokeLinejoin="round" strokeLinecap="round" />}
          {pins.map(({ m, cx }) => {
            const past = m.frame <= playhead;
            const critical = m.severity === "critical";
            const active = activeMarker === m.n;
            const stroke = critical ? "var(--danger)" : "var(--fg)";
            const solid = past && (critical || active);
            return (
              <g key={m.n} opacity={past ? 1 : 0.3}>
                <path d={`M${cx},${PIN_ROW + 9} L${x(m.frame)},${PIN_ROW + 18} L${x(m.frame)},${base}`} fill="none" stroke={stroke} strokeOpacity={active ? 0.55 : 0.14} strokeWidth={1} />
                <circle cx={cx} cy={PIN_ROW} r={9} fill={solid ? stroke : "var(--bg)"} stroke={stroke} strokeWidth={1.25} />
                <text x={cx} y={PIN_ROW + 3.5} textAnchor="middle" fontSize={10} fontWeight={600} fill={solid ? "var(--bg)" : stroke}>
                  {m.n}
                </text>
                <title>{m.title}</title>
              </g>
            );
          })}
          <line x1={x(playhead)} x2={x(playhead)} y1={top} y2={base} stroke="var(--fg)" strokeOpacity={0.3} strokeWidth={1} />
          {cur != null && <circle cx={x(playhead)} cy={y(cur)} r={4.5} fill={ink} stroke="var(--bg)" strokeWidth={2.5} />}
          {hover != null && hover !== playhead && <line x1={x(hover)} x2={x(hover)} y1={top} y2={base} stroke="var(--muted)" strokeOpacity={0.5} strokeWidth={1} />}
        </svg>
      )}
      {hover != null && hv != null && width > 0 && (
        <div
          className="num pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded bg-fg px-1.5 py-0.5 text-[11px] font-medium text-bg"
          style={{ left: Math.min(width - 40, Math.max(40, x(hover))), top: Math.max(top + 18, y(hv) - 8) }}
        >
          {format(hv)}
        </div>
      )}
    </div>
  );
}
