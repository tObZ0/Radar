"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { price } from "@/lib/format";
import { Tabs } from "./ui";

const RANGES = [["1d", "24h"], ["7d", "7 days"], ["all", "All"]] as const;
const H = 260, PAD = { t: 14, r: 72, b: 26, l: 4 };

/** Price after each trade. A step line, because the price only changes when someone trades. */
export function PriceChart({ series, quote, startedAt, example }: { series: { t: number; p: number }[]; quote: string; startedAt: number; example: boolean }) {
  const [range, setRange] = useState<"1d" | "7d" | "all">("all");
  const [hover, setHover] = useState<number | null>(null);
  const [w, setW] = useState(720);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = box.current; if (!el) return; const o = new ResizeObserver(([e]) => setW(Math.max(260, e.contentRect.width))); o.observe(el); return () => o.disconnect(); }, []);
  const [now, setNow] = useState(0);
  useEffect(() => setNow(Date.now()), [series]);
  const pts = useMemo(() => {
    const from = range === "all" ? startedAt : now - (range === "1d" ? 864e5 : 7 * 864e5);
    const inside = series.filter((x) => x.t >= from);
    const before = series.findLast((x) => x.t < from);
    return before ? [{ t: from, p: before.p }, ...inside] : inside;
  }, [series, range, now, startedAt]);

  const t0 = pts[0]?.t ?? 0, t1 = Math.max(now, (pts.at(-1)?.t ?? 1) + 1);
  const ps = pts.map((p) => p.p);
  let lo = Math.min(...ps), hi = Math.max(...ps);
  if (!(hi - lo > hi * 0.001)) { lo *= 0.95; hi *= 1.05; }
  const m = (hi - lo) * 0.08; lo = Math.max(0, lo - m); hi += m;
  const X = (t: number) => PAD.l + ((t - t0) / Math.max(1, t1 - t0)) * (w - PAD.l - PAD.r);
  const Y = (p: number) => PAD.t + (1 - (p - lo) / (hi - lo || 1)) * (H - PAD.t - PAD.b);
  const path = pts.map((p, i) => (i ? `H${X(p.t).toFixed(1)}V${Y(p.p).toFixed(1)}` : `M${X(p.t).toFixed(1)} ${Y(p.p).toFixed(1)}`)).join("") + `H${X(t1).toFixed(1)}`;
  const move = (clientX: number) => { const r = box.current!.getBoundingClientRect(); const t = t0 + ((clientX - r.left - PAD.l) / (w - PAD.l - PAD.r)) * (t1 - t0); let i = pts.findLastIndex((p) => p.t <= t); if (i < 0) i = 0; setHover(i); };
  const at = hover !== null ? pts[Math.min(hover, pts.length - 1)] : null;
  const date = (t: number, long = false) => new Date(t).toLocaleString("en", long ? { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" } : range === "1d" || t1 - t0 < 1728e5 ? { hour: "2-digit", minute: "2-digit" } : { month: "short", day: "numeric" });

  return (
    <section className="card p-4" aria-label="Price chart">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h2 className="text-[14px]">Price in {quote}{example && <span className="font-normal text-soft text-[13px]"> (example data)</span>}</h2>
        <Tabs label="Time range" value={range} onChange={setRange} items={RANGES} />
      </div>
      <div ref={box} className="relative" style={{ height: H }}>
        {pts.length < 1 || !now ? <p className="text-soft grid place-items-center h-full">{series.length ? "" : "The chart starts with the first trade."}</p> : (
          <>
            <svg width={w} height={H} role="img" aria-label={`Price from ${price(pts[0].p)} to ${price(pts.at(-1)!.p)} ${quote}`} tabIndex={0} className="block touch-pan-y"
              onPointerMove={(e) => move(e.clientX)} onPointerDown={(e) => move(e.clientX)} onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)}
              onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); setHover((h) => Math.min(pts.length - 1, Math.max(0, (h ?? pts.length - 1) + (e.key === "ArrowLeft" ? -1 : 1)))); } }}>
              {[0.1, 0.5, 0.9].map((f) => { const p = lo + (hi - lo) * f; return <g key={f}><line x1={PAD.l} x2={w - PAD.r} y1={Y(p)} y2={Y(p)} stroke="#1a1e24" /><text x={w - PAD.r + 8} y={Y(p) + 4} fontSize="12" fill="#929cab">{price(p)}</text></g>; })}
              {[0, 0.5, 1].map((f) => <text key={f} x={X(t0 + (t1 - t0) * f)} y={H - 6} fontSize="12" fill="#929cab" textAnchor={f === 0 ? "start" : f === 1 ? "end" : "middle"}>{date(t0 + (t1 - t0) * f)}</text>)}
              <path d={`${path}V${H - PAD.b}H${X(t0).toFixed(1)}Z`} fill="#7cc4ff" fillOpacity=".06" />
              <path d={path} fill="none" stroke="#7cc4ff" strokeWidth="1.4" strokeLinejoin="round" />
              {at && <><line x1={X(at.t)} x2={X(at.t)} y1={PAD.t} y2={H - PAD.b} stroke="#e9edf2" strokeDasharray="3 3" /><circle cx={X(at.t)} cy={Y(at.p)} r="4" fill="#7cc4ff" stroke="#0a0b0d" strokeWidth="2" /></>}
            </svg>
            {at && <div className="absolute top-0 pointer-events-none rounded-[4px] bg-sunken border border-line text-[13px] px-2.5 py-1.5 whitespace-nowrap" style={{ left: Math.min(Math.max(0, X(at.t) - 70), w - 170) }}><strong>{price(at.p)} {quote}</strong><br />{date(at.t, true)}</div>}
          </>
        )}
      </div>
    </section>
  );
}
