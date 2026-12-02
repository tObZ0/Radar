"use client";
import { useMemo } from "react";
import Link from "next/link";
import { Card, CardHeader, DemoTag, Stat, TokenMark, Badge } from "@/components/ui";
import { AreaSeries, Bars, Donut } from "@/components/charts";
import { DemoBanner } from "@/components/launches";
import { useProjects } from "@/lib/projects";
import { demoAnalytics } from "@/lib/demo";
import { fmt, pct } from "@/lib/format";

export default function Analytics() {
  const { projects, demo } = useProjects();
  const a = useMemo(() => demoAnalytics(), []);
  const done = projects.filter((p) => p.status === "completed");
  const raised = projects.filter((p) => !["failed", "cancelled"].includes(p.status)).reduce((s, p) => s + p.raised, 0);
  const byQuote = Object.entries(projects.reduce<Record<string, number>>((m, p) => ((m[p.quote] = (m[p.quote] ?? 0) + p.raised), m), {}));
  const totQ = byQuote.reduce((s, [, v]) => s + v, 0) || 1;
  const success = projects.filter((p) => p.status === "completed").length / Math.max(1, projects.filter((p) => ["completed", "failed"].includes(p.status)).length);
  const vol = a.daily.reduce((s, d) => s + d.volume, 0);
  const tag = demo ? <DemoTag /> : <Badge tone="muted">Requires indexer</Badge>;

  return (
    <div className="space-y-6 py-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
        <p className="mt-1 text-sm text-muted">Launch, liquidity and post-listing performance across the launchpad.</p>
      </div>
      {demo && <DemoBanner />}

      <Card className="grid grid-cols-2 gap-6 p-5 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Total funds raised" value={`${fmt(raised)} HYPE`} />
        <Stat label="Projects launched" value={projects.length} />
        <Stat label="Active projects" value={projects.filter((p) => p.status === "live").length} />
        <Stat label="Success rate" value={pct(success)} />
        <Stat label="60d trading volume" value={demo ? `${fmt(vol)} HYPE` : "—"} sub={!demo ? "Indexer pending" : undefined} />
        <Stat label="Locked liquidity" value={demo ? `${fmt(a.daily.at(-1)!.liquidity)} HYPE` : "—"} sub={!demo ? "Indexer pending" : undefined} />
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Trading volume" sub="Daily volume across launchpad pairs" right={tag} />
          <div className="p-4">{demo ? <AreaSeries data={a.daily} x="t" y="volume" name="Volume" unit="HYPE" /> : <Pending />}</div>
        </Card>
        <Card>
          <CardHeader title="Liquidity" sub="Total value in launchpad pools and locks" right={tag} />
          <div className="p-4">{demo ? <AreaSeries data={a.daily} x="t" y="liquidity" name="Liquidity" unit="HYPE" color="#7ab6ff" /> : <Pending />}</div>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader title="Historical launches" sub="Launches and successful raises per month" right={tag} />
          <div className="p-4">{demo ? <Bars data={a.monthly} x="month" bars={[{ key: "success", name: "Successful" }, { key: "launches", name: "Total", color: "#2e3036" }]} /> : <Pending />}</div>
        </Card>
        <Card>
          <CardHeader title="Raise by quote asset" right={demo && <DemoTag />} />
          <div className="p-5"><Donut size={150} data={byQuote.map(([k, v]) => ({ label: k, value: v / totQ }))} /></div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Cumulative funds raised" right={tag} />
        <div className="p-4">{demo ? <AreaSeries data={a.monthly} x="month" y="cumulative" name="Cumulative" unit="HYPE" timeAxis={false} /> : <Pending />}</div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="Project performance" sub="Completed launches since TGE" right={demo && <DemoTag />} />
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr className="border-b border-line text-left text-[11px] uppercase tracking-[0.08em] text-faint">
              {["Project", "Raised", "Since TGE", "Pool liquidity", "24h volume", "Holders"].map((h) => <th key={h} className="px-5 py-3 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>
              {done.length === 0 && <tr><td colSpan={6} className="px-5 py-10 text-center text-muted">No completed launches yet.</td></tr>}
              {done.map((p) => (
                <tr key={p.id} className="border-b border-line/70 last:border-0 hover:bg-surface-2/60">
                  <td className="px-5 py-3"><Link href={`/launch/${p.id}`} className="flex items-center gap-3"><TokenMark symbol={p.symbol} hue={p.hue} size={28} />{p.name}</Link></td>
                  <td className="num px-5 py-3">{fmt(p.raised)} {p.quote}</td>
                  <td className={`num px-5 py-3 ${p.perf && p.perf.multiple >= 1 ? "text-lime" : "text-danger"}`}>{p.perf ? `${p.perf.multiple.toFixed(2)}x` : "—"}</td>
                  <td className="num px-5 py-3">{p.perf ? `${fmt(p.perf.liquidity)} ${p.quote}` : "—"}</td>
                  <td className="num px-5 py-3">{p.perf ? `${fmt(p.perf.volume24h)} ${p.quote}` : "—"}</td>
                  <td className="num px-5 py-3">{p.perf ? fmt(p.perf.holders, 0) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function Pending() {
  return <div className="grid h-[240px] place-items-center text-center text-sm text-muted">Historical series require the launchpad indexer.<br />Live KPIs above are read directly from contracts.</div>;
}
