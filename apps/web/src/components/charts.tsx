"use client";
import { useEffect, useRef, useState } from "react";
import { ColorType, createChart, HistogramSeries, LineSeries, type IChartApi, type UTCTimestamp } from "lightweight-charts";

const css = (name: string) => (typeof window === "undefined" ? "#888" : getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888");

export interface SeriesDef { key: string; label: string; color: string; kind: "bar" | "line"; points: { t: string; v: number }[] }

/**
 * Time-series chart on TradingView Lightweight Charts. One y-scale only:
 * series of different units are drawn as separate charts by the caller.
 * Crosshair tooltip lists every series at the hovered time.
 */
export function TimeChart({ series, height = 220, format = (v: number) => v.toLocaleString("en-US") }: { series: SeriesDef[]; height?: number; format?: (v: number) => string }) {
  const el = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const [tip, setTip] = useState<{ x: number; time: string; rows: { label: string; color: string; v: number }[] } | null>(null);

  useEffect(() => {
    if (!el.current) return;
    const chart = createChart(el.current, {
      height,
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: css("--color-faint"), fontFamily: "var(--font-geist-sans)", fontSize: 11, attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: "rgba(255,255,255,0.04)" } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
      crosshair: { vertLine: { color: "rgba(255,255,255,0.18)", labelVisible: false }, horzLine: { visible: false, labelVisible: false } },
      handleScroll: false,
      handleScale: false,
    });
    chartRef.current = chart;
    const handles = series.map((s) => {
      const data = s.points.map((p) => ({ time: (Date.parse(p.t) / 1000) as UTCTimestamp, value: p.v }));
      const h =
        s.kind === "bar"
          ? chart.addSeries(HistogramSeries, { color: s.color, priceLineVisible: false, lastValueVisible: false, priceFormat: { type: "custom", formatter: format } })
          : chart.addSeries(LineSeries, { color: s.color, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerRadius: 4, priceFormat: { type: "custom", formatter: format } });
      h.setData(data);
      return { s, h };
    });
    chart.timeScale().fitContent();
    chart.subscribeCrosshairMove((p) => {
      if (!p.time || !p.point) return setTip(null);
      const rows = handles.flatMap(({ s, h }) => {
        const d = p.seriesData.get(h) as { value?: number } | undefined;
        return d?.value !== undefined ? [{ label: s.label, color: s.color, v: d.value }] : [];
      });
      setTip({ x: p.point.x, time: new Date((p.time as number) * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }), rows });
    });
    return () => {
      chart.remove();
      chartRef.current = null;
    };
  }, [series, height, format]);

  return (
    <div className="relative">
      {series.length > 1 && (
        <div className="mb-2 flex flex-wrap gap-3 text-[11px] text-muted">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-sm" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
      <div ref={el} style={{ height }} />
      {tip && tip.rows.length > 0 && (
        <div className="pop pointer-events-none absolute top-6 z-10 min-w-36 px-2.5 py-2 text-xs" style={{ left: Math.min(Math.max(tip.x + 12, 0), (el.current?.clientWidth ?? 300) - 160) }}>
          <div className="mb-1 text-faint">{tip.time}</div>
          {tip.rows.map((r) => (
            <div key={r.label} className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-muted"><span className="size-2 rounded-sm" style={{ background: r.color }} />{r.label}</span>
              <span className="tnum text-ink">{format(r.v)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Horizontal ranked bars (HTML) with values as text; one series, one color. */
export function RankBars({ rows, format }: { rows: { label: string; value: number; sub?: string }[]; format: (v: number) => string }) {
  const max = Math.max(...rows.map((r) => r.value), 0) || 1;
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.label} className="group" title={`${r.label}: ${format(r.value)}`}>
          <div className="mb-1 flex justify-between text-xs">
            <span className="text-muted">{r.label}</span>
            <span className="tnum text-ink">{format(r.value)}{r.sub && <span className="ml-2 text-faint">{r.sub}</span>}</span>
          </div>
          <div className="h-1.5 rounded-full bg-hover">
            <div className="h-1.5 rounded-full bg-s1 transition-[width] group-hover:bg-accent-strong" style={{ width: `${Math.max(1.5, (r.value / max) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
