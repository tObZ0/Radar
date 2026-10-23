"use client";
import { useEffect, useRef } from "react";
import { CandlestickSeries, ColorType, HistogramSeries, createChart, type UTCTimestamp } from "lightweight-charts";
import { useTheme } from "./theme";

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

/** Candles + optional USD volume histogram, themed from CSS tokens. */
export function PriceChart({ candles, volume, height = 300 }: { candles: Candle[]; volume?: { time: number; value: number }[]; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const { resolved } = useTheme();
  useEffect(() => {
    if (!ref.current) return;
    const css = getComputedStyle(document.documentElement);
    const v = (n: string) => css.getPropertyValue(n).trim();
    const chart = createChart(ref.current, {
      height,
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: v("--muted"), fontSize: 11 },
      grid: { vertLines: { color: v("--chart-grid") }, horzLines: { color: v("--chart-grid") } },
      rightPriceScale: { borderColor: v("--border") },
      timeScale: { borderColor: v("--border"), timeVisible: true },
      crosshair: { mode: 1 },
    });
    const cs = chart.addSeries(CandlestickSeries, {
      upColor: v("--ok"),
      downColor: v("--danger"),
      borderVisible: false,
      wickUpColor: v("--ok"),
      wickDownColor: v("--danger"),
      priceFormat: { type: "price", precision: 8, minMove: 0.00000001 },
    });
    cs.setData(candles.map((c) => ({ ...c, time: c.time as UTCTimestamp })));
    if (volume?.length) {
      const hs = chart.addSeries(HistogramSeries, { color: v("--primary"), priceFormat: { type: "volume" }, priceScaleId: "vol" });
      chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
      hs.setData(volume.map((x) => ({ time: x.time as UTCTimestamp, value: x.value })));
    }
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [candles, volume, height, resolved]);
  return <div ref={ref} style={{ height }} className="w-full" data-testid="price-chart" />;
}

/** Horizontal share bars (holder distribution etc.). */
export function ShareBars({ rows }: { rows: { label: React.ReactNode; share: number; tag?: string }[] }) {
  const max = Math.max(...rows.map((r) => r.share), 0.0001);
  return (
    <ul className="space-y-1.5">
      {rows.map((r, i) => (
        <li key={i} className="grid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-3 text-xs">
          <div className="min-w-0">
            <div className="mb-0.5 flex items-center gap-2 truncate">
              {r.label}
              {r.tag && <span className="rounded bg-surface-2 px-1 text-[10px] text-muted">{r.tag}</span>}
            </div>
            <div className="h-1.5 rounded bg-surface-2">
              <div className="h-1.5 rounded bg-primary" style={{ width: `${(r.share / max) * 100}%` }} />
            </div>
          </div>
          <span className="num text-right font-mono">{(r.share * 100).toFixed(2)}%</span>
        </li>
      ))}
    </ul>
  );
}
