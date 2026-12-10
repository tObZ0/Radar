"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, LayoutGrid, List, Search, Rocket, Lock, ShieldAlert } from "lucide-react";
import { AUDITED } from "@/lib/contracts";
import { Badge, Button, Card, Empty, Input, Progress, Segmented, Skeleton, TokenMark } from "./ui";
import { STATUS_META, isCompleted } from "@/lib/projects";
import { cn, date, duration, fmt, pct } from "@/lib/format";
import type { Project } from "@/lib/types";

export function StatusBadge({ p }: { p: Project }) {
  const m = STATUS_META[p.status];
  return <Badge tone={m.tone} dot={p.status === "live"}>{m.label}</Badge>;
}

export function timing(p: Project, now: number) {
  if (p.status === "upcoming") return `Starts in ${duration(p.start - now)}`;
  if (p.status === "live") return `Ends in ${duration(p.end - now)}`;
  return `Ended ${date(p.end)}`;
}

export function ProjectCard({ p, now }: { p: Project; now: number }) {
  const prog = p.raised / p.hardCap;
  return (
    <Link href={`/launch/${p.id}`} className="group block">
      <Card className="h-full p-4 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-line-strong">
        <div className="flex items-start gap-3">
          <TokenMark symbol={p.symbol} hue={p.hue} size={40} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-[15px] font-medium">{p.name}</span>
              {p.saleType === "private" && <Lock className="size-3 shrink-0 text-muted" aria-label="Private sale" />}
              {p.index?.eligible && <Badge tone="lime" className="shrink-0">Index</Badge>}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
              <span className="num">${p.symbol}</span><span className="text-faint">·</span><span>{p.category}</span>
            </div>
          </div>
          <StatusBadge p={p} />
        </div>

        <div className="mt-4">
          <div className="flex items-baseline justify-between text-xs">
            <span className="num text-fg">{fmt(p.raised)} <span className="text-muted">/ {fmt(p.hardCap)} {p.quote}</span></span>
            <span className="num text-muted">{pct(prog)}</span>
          </div>
          <Progress value={prog} soft={p.softCap / p.hardCap} className="mt-2" />
        </div>

        <dl className="mt-4 grid grid-cols-3 gap-x-3 gap-y-3 border-t border-line pt-3.5 text-xs">
          <Cell k="Price" v={`${fmt(p.price)} ${p.quote}`} />
          <Cell k="Pair" v={`${p.symbol}/${p.quote}`} />
          <Cell k="Liquidity" v={`${p.liquidityBps / 100}% · ${p.lpLockDays}d`} />
          <Cell k="Start" v={date(p.start)} />
          <Cell k="End" v={date(p.end)} />
          <Cell k={p.perf ? "Since TGE" : "Timing"} v={p.perf ? <span className={p.perf.multiple >= 1 ? "text-lime" : "text-danger"}>{p.perf.multiple.toFixed(2)}x</span> : timing(p, now).replace(/^(Starts|Ends) in /, "")} />
        </dl>
      </Card>
    </Link>
  );
}

function Cell({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-faint">{k}</dt>
      <dd className="num mt-0.5 truncate text-fg/90">{v}</dd>
    </div>
  );
}

export function LaunchTable({ items, now }: { items: Project[]; now: number }) {
  return (
    <Card className="overflow-hidden">
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full min-w-[920px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-[11px] uppercase tracking-[0.08em] text-faint">
              {["Project", "Status", "Raised", "Progress", "Price", "Pair", "Liquidity", "Window"].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {items.map((p) => (
              <tr key={p.id} className="group border-b border-line/70 last:border-0 hover:bg-surface-2/60">
                <td className="px-4 py-3">
                  <Link href={`/launch/${p.id}`} className="flex items-center gap-3">
                    <TokenMark symbol={p.symbol} hue={p.hue} size={30} />
                    <div><div className="font-medium group-hover:text-lime">{p.name}</div><div className="num text-xs text-muted">${p.symbol}</div></div>
                  </Link>
                </td>
                <td className="px-4 py-3"><StatusBadge p={p} /></td>
                <td className="num px-4 py-3">{fmt(p.raised)} <span className="text-muted">/ {fmt(p.hardCap)}</span></td>
                <td className="px-4 py-3"><div className="flex items-center gap-2"><Progress value={p.raised / p.hardCap} className="w-24" /><span className="num text-xs text-muted">{pct(p.raised / p.hardCap)}</span></div></td>
                <td className="num px-4 py-3">{fmt(p.price)} {p.quote}</td>
                <td className="num px-4 py-3 text-muted">{p.symbol}/{p.quote}</td>
                <td className="num px-4 py-3 text-muted">{p.liquidityBps / 100}% · {p.lpLockDays}d lock</td>
                <td className="px-4 py-3 text-xs text-muted">{timing(p, now)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function CalendarView({ items, now }: { items: Project[]; now: number }) {
  const base = new Date(now);
  const [offset, setOffset] = useState(0);
  const y = base.getUTCFullYear(), m = base.getUTCMonth() + offset;
  const first = new Date(Date.UTC(y, m, 1));
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const cells = Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, i) => i - lead + 1);
  const todayKey = new Date(now).toISOString().slice(0, 10);
  const on = (d: number) => {
    const s = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), d), e = s + 86_400_000;
    return items.filter((p) => p.start < e && p.end >= s);
  };
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div className="text-sm font-medium">{first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}</div>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => setOffset((o) => o - 1)} aria-label="Previous month"><ChevronLeft className="size-4" /></Button>
          <Button size="sm" variant="ghost" onClick={() => setOffset(0)}>Today</Button>
          <Button size="sm" variant="ghost" onClick={() => setOffset((o) => o + 1)} aria-label="Next month"><ChevronRight className="size-4" /></Button>
        </div>
      </div>
      <div className="grid grid-cols-7 border-b border-line text-center text-[11px] uppercase tracking-wider text-faint">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-2">{d}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((d, i) => {
          const valid = d >= 1 && d <= days;
          const key = valid ? new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), d)).toISOString().slice(0, 10) : "";
          const list = valid ? on(d) : [];
          return (
            <div key={i} className={cn("min-h-[92px] border-b border-r border-line/70 p-1.5 [&:nth-child(7n)]:border-r-0", !valid && "bg-bg/40")}>
              {valid && (
                <>
                  <div className={cn("num mb-1 inline-grid size-5 place-items-center rounded text-[11px]", key === todayKey ? "bg-lime font-semibold text-black" : "text-faint")}>{d}</div>
                  <div className="space-y-0.5">
                    {list.slice(0, 3).map((p) => (
                      <Link key={p.id} href={`/launch/${p.id}`} className="block truncate rounded px-1.5 py-0.5 text-[11px] hover:brightness-125"
                        style={{ background: `hsl(${p.hue} 40% 14%)`, color: `hsl(${p.hue} 70% 78%)` }}>
                        {p.symbol}
                      </Link>
                    ))}
                    {list.length > 3 && <div className="px-1 text-[10px] text-faint">+{list.length - 3} more</div>}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

type Tab = "all" | "live" | "upcoming" | "completed" | "featured";
type Sort = "ending" | "raised" | "progress" | "newest";
type View = "grid" | "table" | "calendar";

export function LaunchBrowser({ projects, now, loading, defaultView = "grid", title = "Launches" }: { projects: Project[]; now: number; loading?: boolean; defaultView?: View; title?: string }) {
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [quote, setQuote] = useState("all");
  const [type, setType] = useState("all");
  const [sort, setSort] = useState<Sort>("ending");
  const [view, setView] = useState<View>(defaultView);
  const quotes = useMemo(() => Array.from(new Set(projects.map((p) => p.quote))), [projects]);
  const counts = useMemo(() => ({
    all: projects.length,
    live: projects.filter((p) => p.status === "live").length,
    upcoming: projects.filter((p) => p.status === "upcoming").length,
    completed: projects.filter(isCompleted).length,
    featured: projects.filter((p) => p.featured).length,
  }), [projects]);

  const items = useMemo(() => {
    const s = q.trim().toLowerCase();
    const order = { live: 0, upcoming: 1, ended: 2, completed: 3, failed: 4, cancelled: 5 };
    return projects
      .filter((p) => tab === "all" || (tab === "completed" ? isCompleted(p) : tab === "featured" ? p.featured : p.status === tab))
      .filter((p) => quote === "all" || p.quote === quote)
      .filter((p) => type === "all" || p.saleType === type)
      .filter((p) => !s || p.name.toLowerCase().includes(s) || p.symbol.toLowerCase().includes(s) || p.category.toLowerCase().includes(s))
      .sort((a, b) =>
        sort === "raised" ? b.raised - a.raised
          : sort === "progress" ? b.raised / b.hardCap - a.raised / a.hardCap
            : sort === "newest" ? b.start - a.start
              : order[a.status] - order[b.status] || (a.status === "upcoming" ? a.start - b.start : a.end - b.end));
  }, [projects, tab, q, quote, type, sort]);

  const tabs: { value: Tab; label: string }[] = [
    { value: "all", label: "All" }, { value: "live", label: "Active" }, { value: "upcoming", label: "Upcoming" },
    { value: "completed", label: "Completed" }, { value: "featured", label: "Featured" },
  ];
  const sel = "h-9 rounded-lg border border-line bg-surface px-2.5 text-sm text-fg outline-none hover:border-line-strong";

  return (
    <section>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-lg font-medium tracking-tight">{title}</h2>
          <div className="scroll-thin mt-3 flex gap-1 overflow-x-auto">
            {tabs.map((t) => (
              <button key={t.value} onClick={() => setTab(t.value)}
                className={cn("flex h-8 items-center gap-2 rounded-lg px-3 text-sm transition-colors", tab === t.value ? "bg-surface-2 text-fg ring-1 ring-line-strong" : "text-muted hover:text-fg")}>
                {t.label}<span className="num text-xs text-faint">{counts[t.value]}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input placeholder="Search name, ticker, category" value={q} onChange={(e) => setQ(e.target.value)} suffix={<Search className="size-3.5" />} className="h-9 w-full sm:w-64" />
          <select aria-label="Quote asset" className={sel} value={quote} onChange={(e) => setQuote(e.target.value)}>
            <option value="all">All pairs</option>
            {quotes.map((q) => <option key={q} value={q}>/{q}</option>)}
          </select>
          <select aria-label="Sale type" className={sel} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="all">Public & private</option><option value="public">Public</option><option value="private">Private</option>
          </select>
          <select aria-label="Sort" className={sel} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="ending">Sort: Relevance</option><option value="raised">Sort: Total raised</option>
            <option value="progress">Sort: Progress</option><option value="newest">Sort: Newest</option>
          </select>
          <Segmented value={view} onChange={setView} options={[
            { value: "grid", label: <LayoutGrid className="size-3.5" aria-label="Grid" /> },
            { value: "table", label: <List className="size-3.5" aria-label="Table" /> },
            { value: "calendar", label: <CalendarDays className="size-3.5" aria-label="Calendar" /> },
          ]} />
        </div>
      </div>

      <div className="mt-5">
        {loading ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[230px] rounded-xl" />)}</div>
        ) : items.length === 0 ? (
          <Card>
            <Empty icon={<Rocket className="size-5" />} title={projects.length ? "No launches match these filters" : "No launches yet"}
              body={projects.length ? "Try a different status, pair or search term." : "Be the first project to launch on this network."}
              action={projects.length
                ? <Button onClick={() => { setTab("all"); setQ(""); setQuote("all"); setType("all"); }}>Reset filters</Button>
                : <Link href="/create"><Button variant="primary">Create Launch</Button></Link>} />
          </Card>
        ) : view === "grid" ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{items.map((p) => <ProjectCard key={p.id} p={p} now={now} />)}</div>
        ) : view === "table" ? <LaunchTable items={items} now={now} /> : <CalendarView items={items} now={now} />}
      </div>
    </section>
  );
}

export function AuditNotice({ compact }: { compact?: boolean }) {
  if (AUDITED) return null;
  return (
    <div className={cn("flex gap-2.5 rounded-xl border border-danger/30 bg-danger/[0.06] text-sm", compact ? "p-3 text-xs" : "px-4 py-3")}>
      <ShieldAlert className={cn("mt-0.5 shrink-0 text-danger", compact ? "size-3.5" : "size-4")} />
      <div className="text-muted">
        <span className="font-medium text-danger">Unaudited contracts.</span>{" "}
        The launchpad smart contracts have not been independently audited. Each sale's hard cap is capped by the platform to limit exposure. Only contribute what you can afford to lose.
        {!compact && <> <Link href="/learn#risks" className="text-fg underline-offset-2 hover:underline">Read the risks</Link>.</>}
      </div>
    </div>
  );
}

export function DemoBanner() {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-warn/25 bg-warn/[0.06] px-4 py-3 text-sm sm:flex-row sm:items-center sm:gap-3">
      <Badge tone="warn">DEMO MODE</Badge>
      <span className="text-muted">Launchpad contracts are not configured on this deployment. Projects and figures shown are <span className="text-fg">sample data</span>, not on-chain information.</span>
    </div>
  );
}
