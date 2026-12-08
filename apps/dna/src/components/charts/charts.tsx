"use client";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis} from "recharts";
import { cn, fmtNum, fmtUsd } from "@/lib/utils";

/** Categorical series, fixed order, validated for the dark panel surface. */
export const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05"] as const;
export const UP = "#53c556";
export const DOWN = "#eb6263";
const AXIS = { stroke: "#474b57", tick: { fill: "#8a8f9d", fontSize: 11 }, tickLine: false } as const;

type Fmt = (v: number) => string;

export function Legend({ items, className }: { items: { label: string; color: string; dashed?: boolean }[]; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-fg-2", className)}>
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          {i.dashed ? <svg width="14" height="4"><line x1="0" y1="2" x2="14" y2="2" stroke={i.color} strokeWidth="2" strokeDasharray="3 2" /></svg> : <span className="size-2 rounded-[2px]" style={{ background: i.color }} />}
          {i.label}
        </span>
      ))}
    </div>
  );
}

type TipPayload = { dataKey?: unknown; name?: unknown; value?: unknown; color?: string; payload?: unknown };
function TipBox({ active, payload, label, fmt, labelFmt }: { active?: boolean; payload?: readonly TipPayload[]; label?: unknown; fmt: Record<string, Fmt>; labelFmt?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-line-strong bg-elevated px-2.5 py-2 text-[11.5px] shadow-xl">
      <div className="mb-1 text-muted">{labelFmt ? labelFmt(String(label)) : String(label)}</div>
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center gap-2">
          <span className="size-2 rounded-[2px]" style={{ background: p.color ?? (p.payload as { fill?: string })?.fill }} />
          <span className="text-fg-2">{String(p.name)}</span>
          <span className="num ml-auto pl-4 text-fg">{(fmt[String(p.dataKey)] ?? ((v: number) => fmtNum(v)))(Number(p.value))}</span>
        </div>
      ))}
    </div>
  );
}

const monthLabel = (p: string) => {
  const d = new Date(p.length === 7 ? `${p}-01T00:00:00Z` : `${p}T00:00:00Z`);
  return d.toLocaleDateString("en-US", p.length === 7 ? { month: "short", year: "2-digit", timeZone: "UTC" } : { month: "short", day: "numeric", timeZone: "UTC" });
};

/** Grouped bars of two series (e.g. buy vs sell volume) over periods. */
export function PairedBars({ data, a, b, height = 200, money = true }: { data: Record<string, number | string>[]; a: { key: string; label: string }; b: { key: string; label: string }; height?: number; money?: boolean }) {
  const f: Fmt = money ? (v) => fmtUsd(v) : (v) => fmtNum(v);
  return (
    <div>
      <Legend items={[{ label: a.label, color: SERIES[0] }, { label: b.label, color: SERIES[1] }]} className="mb-2" />
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} barGap={2} barCategoryGap="22%" margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} strokeDasharray="0" />
          <XAxis dataKey="period" {...AXIS} tickFormatter={monthLabel} minTickGap={18} />
          <YAxis {...AXIS} axisLine={false} width={52} tickFormatter={(v) => (money ? fmtUsd(v) : fmtNum(v))} />
          <Tooltip cursor={{ fill: "rgba(255,255,255,0.03)" }} content={(p) => <TipBox {...p} fmt={{ [a.key]: f, [b.key]: f }} labelFmt={monthLabel} />} />
          <Bar dataKey={a.key} name={a.label} fill={SERIES[0]} radius={[3, 3, 0, 0]} maxBarSize={18} />
          <Bar dataKey={b.key} name={b.label} fill={SERIES[1]} radius={[3, 3, 0, 0]} maxBarSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** One series of bars (no legend; the panel title names it). */
export function SingleBars({ data, x, y, name, height = 180, fmt = (v) => fmtNum(v), color = SERIES[0], xFmt }: { data: Record<string, number | string>[]; x: string; y: string; name: string; height?: number; fmt?: Fmt; color?: string; xFmt?: (v: string) => string }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} barCategoryGap="18%" margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey={x} {...AXIS} tickFormatter={xFmt} interval="preserveStartEnd" />
        <YAxis {...AXIS} axisLine={false} width={40} allowDecimals={false} tickFormatter={(v) => fmt(v)} />
        <Tooltip cursor={{ fill: "rgba(255,255,255,0.03)" }} content={(p) => <TipBox {...p} fmt={{ [y]: fmt }} labelFmt={xFmt} />} />
        <Bar dataKey={y} name={name} fill={color} radius={[3, 3, 0, 0]} maxBarSize={36} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Diverging horizontal bars for signed values (PnL); labelled with sign and value so colour is not the only cue. */
export function SignedBars({ data, height }: { data: { name: string; value: number }[]; height?: number }) {
  const h = height ?? Math.max(120, data.length * 26 + 30);
  return (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={data} layout="vertical" barCategoryGap="22%" margin={{ top: 0, right: 64, bottom: 0, left: 0 }}>
        <CartesianGrid horizontal={false} />
        <XAxis type="number" {...AXIS} tickFormatter={(v) => fmtUsd(v)} />
        <YAxis type="category" dataKey="name" {...AXIS} axisLine={false} width={78} />
        <ReferenceLine x={0} stroke="#474b57" />
        <Tooltip cursor={{ fill: "rgba(255,255,255,0.03)" }} content={(p) => <TipBox {...p} fmt={{ value: (v) => fmtUsd(v, { sign: true }) }} />} />
        <Bar dataKey="value" name="Realized PnL" radius={3} maxBarSize={14} label={{ position: "right", fill: "#b6bac6", fontSize: 11, formatter: (v: unknown) => fmtUsd(Number(v), { sign: true }) }}>
          {data.map((d) => (
            <Cell key={d.name} fill={d.value >= 0 ? UP : DOWN} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Cumulative line (one series). */
export function CumulativeLine({ data, x, y, name, height = 180, fmt = (v) => fmtUsd(v) }: { data: Record<string, number | string>[]; x: string; y: string; name: string; height?: number; fmt?: Fmt }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey={x} {...AXIS} tickFormatter={monthLabel} minTickGap={24} />
        <YAxis {...AXIS} axisLine={false} width={56} tickFormatter={(v) => fmt(v)} />
        <ReferenceLine y={0} stroke="#474b57" />
        <Tooltip cursor={{ stroke: "#474b57" }} content={(p) => <TipBox {...p} fmt={{ [y]: fmt }} labelFmt={monthLabel} />} />
        <Line type="monotone" dataKey={y} name={name} stroke={SERIES[0]} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: "#111318", strokeWidth: 2 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Multiple lines (one per wallet), up to four, legend + fixed colours. */
export function MultiLine({ data, series, height = 220, fmt = (v) => fmtNum(v) }: { data: Record<string, number | string | null>[]; series: { key: string; label: string }[]; height?: number; fmt?: Fmt }) {
  return (
    <div>
      <Legend items={series.map((s, i) => ({ label: s.label, color: SERIES[i]! }))} className="mb-2" />
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="period" {...AXIS} tickFormatter={monthLabel} minTickGap={24} />
          <YAxis {...AXIS} axisLine={false} width={44} tickFormatter={(v) => fmt(v)} />
          <Tooltip cursor={{ stroke: "#474b57" }} content={(p) => <TipBox {...p} fmt={Object.fromEntries(series.map((s) => [s.key, fmt]))} labelFmt={monthLabel} />} />
          {series.map((s, i) => (
            <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={SERIES[i]} strokeWidth={2} dot={false} connectNulls activeDot={{ r: 4, stroke: "#111318", strokeWidth: 2 }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Grouped bars, one series per wallet. */
export function GroupedBars({ data, x, series, height = 200 }: { data: Record<string, number | string>[]; x: string; series: { key: string; label: string }[]; height?: number }) {
  return (
    <div>
      <Legend items={series.map((s, i) => ({ label: s.label, color: SERIES[i]! }))} className="mb-2" />
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} barGap={2} barCategoryGap="20%" margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey={x} {...AXIS} />
          <YAxis {...AXIS} axisLine={false} width={32} allowDecimals={false} />
          <Tooltip cursor={{ fill: "rgba(255,255,255,0.03)" }} content={(p) => <TipBox {...p} fmt={{}} />} />
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={SERIES[i]} radius={[3, 3, 0, 0]} maxBarSize={14} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** 24-cell hour-of-day strip (sequential single hue: blue, light→dark by count). */
export function HourStrip({ hours }: { hours: number[] }) {
  const max = Math.max(1, ...hours);
  return (
    <div>
      <div className="grid grid-cols-24 gap-[2px]" style={{ gridTemplateColumns: "repeat(24, minmax(0, 1fr))" }}>
        {hours.map((c, h) => (
          <div key={h} title={`${String(h).padStart(2, "0")}:00 UTC · ${c} tx`} className="h-6 rounded-[2px]" style={{ background: c ? `rgba(51,140,237,${0.15 + 0.85 * (c / max)})` : "#1a1d25" }} />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-faint">
        <span>00h</span>
        <span>06h</span>
        <span>12h</span>
        <span>18h</span>
        <span>23h UTC</span>
      </div>
    </div>
  );
}
