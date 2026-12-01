"use client";
import { useEffect, useRef, useState } from "react";
import { CandlestickSeries, ColorType, createChart, LineSeries, type IChartApi, type UTCTimestamp } from "lightweight-charts";
import { LineChart } from "lucide-react";
import { useReference, useTrades } from "@/lib/hooks";
import { Badge, Empty, Panel, PanelHeader, cx } from "../ui";

const INTERVALS = ["5m", "15m", "1h", "4h", "1d"];

/**
 * Minimal chart: HyperCore reference candles (clearly labelled, external) plus DARKPOOL's own settlement prints.
 * Nothing is synthesised. Each source shows its own unavailable state.
 */
export function PriceChart({ className, height = 360 }: { className?: string; height?: number }) {
  const [interval, setIntervalV] = useState("1h");
  const ref = useReference(interval);
  const trades = useTrades();
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);

  const refOk = ref.data?.available === true;
  const prints = (trades.data?.trades ?? [])
    .map((t) => ({ time: Number(t.ts) as UTCTimestamp, value: Number(BigInt(t.price_x18)) / 1e6 }))
    .sort((a, b) => a.time - b.time)
    .filter((p, i, arr) => i === arr.length - 1 || arr[i + 1]!.time !== p.time);

  useEffect(() => {
    if (!el.current) return;
    const c = createChart(el.current, {
      height,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#8b8b98", fontFamily: "var(--font-geist-mono)", fontSize: 11, attributionLogo: false },
      grid: { vertLines: { color: "rgba(255,255,255,0.03)" }, horzLines: { color: "rgba(255,255,255,0.035)" } },
      rightPriceScale: { borderColor: "#22222b" },
      timeScale: { borderColor: "#22222b", timeVisible: true },
      crosshair: { vertLine: { color: "#2d2d38", labelBackgroundColor: "#1b1b23" }, horzLine: { color: "#2d2d38", labelBackgroundColor: "#1b1b23" } },
      autoSize: true,
    });
    chart.current = c;
    return () => { c.remove(); chart.current = null; };
  }, [height]);

  useEffect(() => {
    const c = chart.current;
    if (!c) return;
    const series: ReturnType<IChartApi["addSeries"]>[] = [];
    if (refOk && ref.data?.available) {
      const s = c.addSeries(CandlestickSeries, { upColor: "#3fbf8c", downColor: "#e4626d", wickUpColor: "#3fbf8c", wickDownColor: "#e4626d", borderVisible: false, priceLineVisible: false });
      s.setData(ref.data.candles.map((k) => ({ time: Math.floor(k.t / 1000) as UTCTimestamp, open: k.o, high: k.h, low: k.l, close: k.c })));
      series.push(s);
    }
    if (prints.length) {
      const s = c.addSeries(LineSeries, { color: "#a493ff", lineWidth: 2, pointMarkersVisible: true, priceLineVisible: false, lastValueVisible: true, title: "DARKPOOL" });
      s.setData(prints);
      series.push(s);
    }
    c.timeScale().fitContent();
    return () => { for (const s of series) { try { c.removeSeries(s); } catch { /* chart disposed */ } } };
  }, [refOk, ref.data, JSON.stringify(prints)]); // eslint-disable-line react-hooks/exhaustive-deps

  const nothing = !refOk && prints.length === 0;
  return (
    <Panel className={className}>
      <PanelHeader
        title="WHYPE / USDC"
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            {refOk ? <Badge>Reference: HyperCore spot</Badge> : <Badge tone="warn" title={ref.data && !ref.data.available ? ref.data.reason : undefined}>Reference unavailable</Badge>}
            <Badge tone="accent">DARKPOOL settlements: {prints.length}</Badge>
          </span>
        }
        right={
          <div className="flex gap-0.5 rounded-md border border-line p-0.5">
            {INTERVALS.map((i) => (
              <button key={i} onClick={() => setIntervalV(i)} className={cx("h-6 rounded px-2 text-[11px]", i === interval ? "bg-panel-3 text-fg" : "text-muted hover:text-fg")}>{i}</button>
            ))}
          </div>
        }
      />
      <div className="relative px-2 pb-2">
        <div ref={el} style={{ height }} className={cx(nothing && "opacity-0")} />
        {nothing && (
          <div className="absolute inset-0 grid place-items-center">
            <Empty icon={<LineChart className="size-4" />} title="No price data to show">
              The HyperCore reference feed is unreachable from the API, and no DARKPOOL batch has settled on this network yet. No synthetic prices are shown.
            </Empty>
          </div>
        )}
      </div>
    </Panel>
  );
}
