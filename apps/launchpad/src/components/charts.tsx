"use client";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmt } from "@/lib/format";

const AXIS = { stroke: "#5c5e66", fontSize: 11, tickLine: false, axisLine: false } as const;
export const SERIES = ["#c5f04a", "#7ab6ff", "#b59cff", "#f2b35d", "#5fd4c4", "#8a8c94"];

function Tip({ active, payload, label, fmtLabel, unit }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string | number; fmtLabel?: (l: string | number) => string; unit?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line-strong bg-surface-2 px-3 py-2 text-xs shadow-xl">
      <div className="mb-1 text-muted">{fmtLabel && label !== undefined ? fmtLabel(label) : label}</div>
      {payload.map((p) => (
        <div key={p.name} className="num flex items-center gap-2"><span className="size-2 rounded-sm" style={{ background: p.color }} />{p.name}<span className="ml-auto pl-4 text-fg">{fmt(p.value)}{unit ? ` ${unit}` : ""}</span></div>
      ))}
    </div>
  );
}

const day = (t: string | number) => new Date(Number(t)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function AreaSeries({ data, x, y, name, height = 240, unit, timeAxis = true, color = SERIES[0] }: { data: Record<string, number | string>[]; x: string; y: string; name: string; height?: number; unit?: string; timeAxis?: boolean; color?: string }) {
  const id = `g-${y}-${name.replace(/\W/g, "")}`;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.22} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="#1c1d22" vertical={false} />
        <XAxis dataKey={x} {...AXIS} tickFormatter={timeAxis ? day : undefined} minTickGap={32} />
        <YAxis {...AXIS} tickFormatter={(v) => fmt(v, 0)} width={48} />
        <Tooltip content={<Tip fmtLabel={timeAxis ? day : undefined} unit={unit} />} cursor={{ stroke: "#2e3036" }} />
        <Area type="monotone" dataKey={y} name={name} stroke={color} strokeWidth={1.75} fill={`url(#${id})`} activeDot={{ r: 3.5, strokeWidth: 0 }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function Bars({ data, x, bars, height = 240, stacked }: { data: Record<string, number | string>[]; x: string; bars: { key: string; name: string; color?: string }[]; height?: number; stacked?: boolean }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 4, left: -8, bottom: 0 }} barCategoryGap="28%">
        <CartesianGrid stroke="#1c1d22" vertical={false} />
        <XAxis dataKey={x} {...AXIS} />
        <YAxis {...AXIS} tickFormatter={(v) => fmt(v, 0)} width={48} />
        <Tooltip content={<Tip />} cursor={{ fill: "rgb(255 255 255 / 0.03)" }} />
        {bars.map((b, i) => (
          <Bar key={b.key} dataKey={b.key} name={b.name} fill={b.color ?? SERIES[i]} radius={stacked && i < bars.length - 1 ? 0 : [3, 3, 0, 0]} stackId={stacked ? "s" : undefined} maxBarSize={28} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function Donut({ data, size = 180 }: { data: { label: string; value: number }[]; size?: number }) {
  const clean = data.filter((d) => d.value > 0);
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div style={{ width: size, height: size }} className="shrink-0">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={clean} dataKey="value" nameKey="label" innerRadius="68%" outerRadius="100%" stroke="#0f1012" strokeWidth={2} paddingAngle={1}>
              {clean.map((_, i) => <Cell key={i} fill={SERIES[i % SERIES.length]} />)}
            </Pie>
            <Tooltip content={({ active, payload }) => active && payload?.[0] ? (
              <div className="rounded-lg border border-line-strong bg-surface-2 px-3 py-1.5 text-xs">{payload[0].name}: <span className="num">{(Number(payload[0].value) * 100).toFixed(1)}%</span></div>
            ) : null} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="w-full space-y-2 text-sm">
        {clean.map((d, i) => (
          <li key={d.label} className="flex items-center gap-2.5">
            <span className="size-2.5 rounded-sm" style={{ background: SERIES[i % SERIES.length] }} />
            <span className="text-muted">{d.label}</span>
            <span className="num ml-auto">{(d.value * 100).toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
