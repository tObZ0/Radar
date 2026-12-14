"use client";
import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Check } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, type SimulationLinkDatum, type SimulationNodeDatum } from "d3-force";
import { api, qs } from "@/lib/client";
import { ago, compact, int, pct, short } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { Etchings, FlowGraph, RuneList, SmartMoney, WalletProfile } from "@/lib/types";
import { Amount, RuneLink, WalletLink } from "../entities";
import { Badge } from "../ui";
import { BlockStrip } from "../block-ring";
import { Eyebrow, Glyph, GLYPHS } from "../brand";
import { FEATURES } from "./catalog";

const rise = { initial: { opacity: 0, y: 16 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: "-80px" }, transition: { duration: 0.6, ease: [0.2, 0.7, 0.2, 1] as const } };

export function FeaturesTour() {
  return (
    <>
      <section className="relative overflow-hidden">
        <div className="rune-pattern fade-edges pointer-events-none absolute inset-0" aria-hidden />
        <div className="relative mx-auto max-w-6xl px-5 pt-16 pb-10 md:pt-24">
          <Eyebrow>The instruments</Eyebrow>
          <h1 className="mt-4 max-w-3xl text-4xl font-semibold leading-[1.05] tracking-[-0.035em] sm:text-6xl">Every instrument, running on live data.</h1>
          <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-muted">Every panel on this page is a live read of the index, not a mock-up. If a source is unavailable, the panel tells you.</p>
          <nav aria-label="Jump to feature" className="mt-10 flex flex-wrap gap-2">
            {FEATURES.map((f) => (
              <a key={f.id} href={`#${f.id}`} className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1.5 text-xs text-muted hairline transition-colors hover:text-ink">
                <Glyph name={f.glyph} className="h-3.5 w-2.5 text-accent" strokeWidth={1.4} />
                {f.title}
              </a>
            ))}
          </nav>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-6">
        <div className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2"><span className="rc-live-dot size-1.5 rounded-full bg-up" /><span className="text-sm font-medium">Latest indexed blocks</span></div>
            <span className="text-[11px] text-faint">Rune transactions per block: <span className="text-s1">■</span> mints <span className="text-s2">■</span> transfers &amp; other</span>
          </div>
          <BlockStrip count={12} />
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-28 px-5 pt-20">
        {FEATURES.map((f, i) => (
          <motion.section key={f.id} id={f.id} {...rise} className={cn("grid scroll-mt-24 items-center gap-10 lg:grid-cols-2 lg:gap-16")}>
            <div className={cn(i % 2 === 1 && "lg:order-2")}>
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-[10px] bg-surface hairline"><Glyph name={f.glyph} className="h-6 w-4 text-accent" /></span>
                <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-faint">{GLYPHS[f.glyph].rune} · {GLYPHS[f.glyph].meaning}</span>
              </div>
              <h2 className="mt-6 text-3xl font-semibold tracking-[-0.025em]">{f.title}</h2>
              <p className="mt-2 text-lg text-ink/90">{f.line}</p>
              <p className="mt-4 leading-relaxed text-muted">{f.body}</p>
              <ul className="mt-6 space-y-2.5">
                {f.points.map((p) => (
                  <li key={p} className="flex gap-2.5 text-sm text-muted"><Check className="mt-0.5 size-4 shrink-0 text-accent" />{p}</li>
                ))}
              </ul>
              <Link href={f.href} className="group mt-8 inline-flex items-center gap-1.5 text-sm font-medium text-accent">Open {f.title} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></Link>
            </div>
            <div className={cn(i % 2 === 1 && "lg:order-1")}>
              <Widget id={f.id} />
            </div>
          </motion.section>
        ))}
      </div>

      <section id="principles" className="mx-auto max-w-6xl scroll-mt-24 px-5 pt-28">
        <div className="card relative overflow-hidden p-8 sm:p-12">
          <div className="rune-pattern pointer-events-none absolute inset-0 opacity-60" aria-hidden />
          <div className="relative grid gap-10 lg:grid-cols-[1fr_1.3fr]">
            <div>
              <Eyebrow>How data is sourced</Eyebrow>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.025em]">The chain is the source of truth.</h2>
              <Link href="/status" className="mt-6 inline-flex items-center gap-1.5 text-sm text-accent">See live coverage and provider health <ArrowRight className="size-4" /></Link>
            </div>
            <dl className="grid gap-6 sm:grid-cols-2">
              {[
                ["Blocks", "Bitcoin Core RPC or an Esplora node. Reorg-safe, with exact rollback."],
                ["Rune state", "Computed by Runecast's own indexer from decoded runestones."],
                ["Market prices", "Shown only when a named provider returns them. Never estimated."],
                ["Coverage", "Runes etched before the index window are flagged as partial coverage."],
              ].map(([t, d]) => (
                <div key={t}>
                  <dt className="font-medium">{t}</dt>
                  <dd className="mt-1.5 text-sm leading-relaxed text-muted">{d}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>
    </>
  );
}

// ── Live widgets ─────────────────────────────────────────────────────────

function Panel({ title, meta, children, href }: { title: string; meta?: ReactNode; children: ReactNode; href?: string }) {
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <div className="flex items-center gap-2 text-sm font-medium"><span className="rc-live-dot size-1.5 rounded-full bg-up" />{title}</div>
        <div className="text-[11px] text-faint">{meta}</div>
      </div>
      <div className="p-5">{children}</div>
      {href && <Link href={href} className="flex items-center justify-end gap-1 border-t border-line px-5 py-2.5 text-xs text-muted hover:text-accent">Open full view <ArrowRight className="size-3" /></Link>}
    </div>
  );
}

function State({ q, empty, children }: { q: { isError: boolean; isLoading: boolean }; empty: boolean; children: ReactNode }) {
  if (q.isError) return <p className="py-6 text-center text-sm text-muted">This data is unavailable right now. Nothing is shown in its place.</p>;
  if (q.isLoading) return <div className="space-y-2">{Array.from({ length: 5 }, (_, i) => <div key={i} className="h-7 animate-pulse rounded bg-raised" />)}</div>;
  if (empty) return <p className="py-6 text-center text-sm text-faint">Nothing in the indexed window yet.</p>;
  return <>{children}</>;
}

function Widget({ id }: { id: string }) {
  switch (id) {
    case "explorer": return <ExplorerWidget />;
    case "wallets": return <WalletWidget />;
    case "smart-money": return <SmartMoneyWidget />;
    case "etchings": return <EtchingWidget />;
    case "flow": return <FlowWidget />;
    case "analyst": return <AnalystWidget />;
    case "alerts": return <AlertsWidget />;
    default: return <WatchlistWidget />;
  }
}

function ExplorerWidget() {
  const q = useQuery({ queryKey: ["runes-feature"], queryFn: () => api<RuneList>("/api/runes?sort=holders&limit=6") });
  const rows = q.data?.items ?? [];
  return (
    <Panel title="Most-held runes" meta={q.data ? `of ${int(q.data.total)} indexed` : undefined} href="/runes?sort=holders">
      <State q={q} empty={!rows.length}>
        <table className="w-full table-fixed text-sm">
          <thead><tr className="text-left text-[11px] text-faint"><th className="pb-2 font-normal">Rune</th><th className="w-20 pb-2 text-right font-normal">Holders</th><th className="w-20 pb-2 text-right font-normal">Txs 24h</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-line">
                <td className="py-2 pr-3"><RuneLink id={r.id} name={r.spacedName} symbol={r.symbol} showId={false} className="max-w-full" /></td>
                <td className="tnum py-2 text-right">{compact(r.holders)}</td>
                <td className="tnum py-2 text-right text-muted">{compact(r.activity24h.txs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.some((r) => !r.complete) && <p className="mt-3 text-[11px] text-faint">Runes etched before the index window show holders seen in indexed blocks only (partial coverage).</p>}
      </State>
    </Panel>
  );
}

function useSmartMoney() {
  return useQuery({ queryKey: ["smart-money", 24, null], queryFn: () => api<SmartMoney>("/api/smart-money?hours=24") });
}

function WalletWidget() {
  const sm = useSmartMoney();
  // a real wallet from the live feed: the receiver of the largest recent whale transfer
  const owner = sm.data?.whales.items.flatMap((t) => t.deltas.filter((d) => !d.delta.startsWith("-")).map((d) => d.owner)).find((o) => !o.startsWith("script:"));
  const w = useQuery({ queryKey: ["wallet", owner], queryFn: () => api<WalletProfile>(`/api/wallets/${owner}`), enabled: !!owner });
  const labels = w.data?.classification.labels ?? [];
  return (
    <Panel title="A wallet from the live feed" meta="receiver of the largest recent transfer" href={owner ? `/wallets/${owner}` : "/wallets"}>
      <State q={{ isError: sm.isError || w.isError, isLoading: sm.isLoading || (!!owner && w.isLoading) }} empty={!owner}>
        <div className="mb-4 flex items-center justify-between gap-3">
          {owner && <WalletLink owner={owner} />}
          {w.data && <span className="text-[11px] text-faint">{int(w.data.summary.txCount)} rune {w.data.summary.txCount === 1 ? "tx" : "txs"} indexed</span>}
        </div>
        {labels.length ? (
          <ul className="space-y-3">
            {labels.slice(0, 3).map((l) => (
              <li key={l.label} className="rounded-md bg-raised p-3 hairline">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone="accent">{l.name}</Badge>
                  <span className="tnum text-[11px] text-faint">score {l.score}</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-muted">{l.evidence[0]?.text}</p>
                <p className="mt-1 text-[11px] text-faint">Rule: {l.criteria}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No behaviour label met its criteria for this wallet{w.data?.classification.unevaluable.length ? `; ${w.data.classification.unevaluable.length} could not be evaluated with current coverage` : ""}.</p>
        )}
      </State>
    </Panel>
  );
}

function SmartMoneyWidget() {
  const q = useSmartMoney();
  const rows = (q.data?.whales.items ?? []).slice(0, 5);
  return (
    <Panel title="Largest transfers vs supply" meta="runes with ≥10 holders · 24h" href="/smart-money">
      <State q={q} empty={!rows.length}>
        <ul className="divide-y divide-line">
          {rows.map((t) => (
            <li key={`${t.txid}:${t.runeId}`} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <RuneLink id={t.runeId} name={t.spacedName} symbol={t.symbol} showId={false} className="text-sm" />
                <div className="mt-0.5 text-[11px] text-faint">{ago(t.time)} · block {int(t.height)}</div>
              </div>
              <div className="text-right">
                <Amount raw={t.moved} divisibility={t.divisibility} className="text-sm" />
                <div className="tnum text-[11px] text-accent">{pct(t.shareOfSupply)} of supply</div>
              </div>
            </li>
          ))}
        </ul>
      </State>
    </Panel>
  );
}

function EtchingWidget() {
  const q = useQuery({ queryKey: ["etchings-feature"], queryFn: () => api<Etchings>("/api/etchings?limit=5") });
  const rows = q.data?.items ?? [];
  return (
    <Panel title="Latest etchings" meta={q.data ? `tip ${int(q.data.tip)}` : undefined} href="/etchings">
      <State q={q} empty={!rows.length}>
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-md bg-raised px-3 py-2.5 hairline">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-surface text-base hairline">{r.symbol ?? "¤"}</span>
              <div className="min-w-0 flex-1">
                <RuneLink id={r.id} name={r.spacedName} showId={false} className="text-sm" />
                <div className="tnum text-[11px] text-faint">#{int(r.number)} · {ago(r.etchedAt)}</div>
              </div>
              {r.mintable ? <Badge tone="up">mintable</Badge> : <Badge>premine only</Badge>}
            </li>
          ))}
        </ul>
      </State>
    </Panel>
  );
}

type N = SimulationNodeDatum & { id: string; kind: string; w: number };
type L = SimulationLinkDatum<N> & { v: number };

function FlowWidget() {
  const ov = useQuery({ queryKey: ["runes-feature"], queryFn: () => api<RuneList>("/api/runes?sort=holders&limit=6") });
  const rune = ov.data?.items[0]?.id;
  const q = useQuery({ queryKey: ["flow-mini", rune], queryFn: () => api<FlowGraph>(`/api/flow${qs({ rune, hours: 24, maxEdges: 40 })}`), enabled: !!rune });
  const layout = useMemo(() => {
    if (!q.data?.nodes.length) return null;
    const vol = (n: { inflow: string; outflow: string }) => Number(n.inflow) + Number(n.outflow);
    const maxV = Math.max(1, ...q.data.nodes.map(vol));
    const nodes: N[] = q.data.nodes.map((n) => ({ id: n.id, kind: n.kind, w: 3 + 9 * Math.sqrt(vol(n) / maxV) }));
    const maxE = Math.max(1, ...q.data.edges.map((e) => Number(e.amount)));
    const links: L[] = q.data.edges.map((e) => ({ source: e.from, target: e.to, v: Number(e.amount) / maxE }));
    const sim = forceSimulation(nodes).force("link", forceLink<N, L>(links).id((d) => d.id).distance(46)).force("charge", forceManyBody().strength(-90)).force("center", forceCenter(240, 150)).force("collide", forceCollide<N>((d) => d.w + 3)).stop();
    for (let i = 0; i < 260; i++) sim.tick();
    for (const n of nodes) { n.x = Math.max(16, Math.min(464, n.x ?? 0)); n.y = Math.max(16, Math.min(284, n.y ?? 0)); }
    return { nodes, links: links as (L & { source: N; target: N })[] };
  }, [q.data]);
  return (
    <Panel title={q.data?.rune ? `${q.data.rune.spacedName} · 24h` : "Rune flow · 24h"} meta={q.data ? `${q.data.nodes.length} nodes · ${q.data.edges.length} edges` : undefined} href={rune ? `/flow?rune=${encodeURIComponent(rune)}` : "/flow"}>
      <State q={{ isError: ov.isError || q.isError, isLoading: ov.isLoading || (!!rune && q.isLoading) }} empty={!layout}>
        {layout && (
          <svg viewBox="0 0 480 300" className="h-auto w-full" role="img" aria-label={`Flow graph of ${q.data?.rune?.spacedName ?? "a rune"} over 24 hours`}>
            {layout.links.map((l, i) => (
              <line key={i} x1={l.source.x} y1={l.source.y} x2={l.target.x} y2={l.target.y} stroke="var(--color-line-strong)" strokeWidth={0.8 + l.v * 3} strokeOpacity={0.9} />
            ))}
            {layout.nodes.map((n) => (
              <circle key={n.id} cx={n.x} cy={n.y} r={n.w} fill={n.kind === "mint" ? "var(--color-s1)" : n.kind === "burn" ? "var(--color-down)" : "var(--color-s2)"} stroke="var(--color-surface)" strokeWidth={2}>
                <title>{n.kind === "wallet" ? short(n.id, 10, 6) : n.kind === "mint" ? "Minted supply" : "Burned"}</title>
              </circle>
            ))}
          </svg>
        )}
        <div className="mt-3 flex flex-wrap gap-4 text-[11px] text-muted">
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-s1" />Minted supply</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-s2" />Wallet</span>
          <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-down" />Burn</span>
          <span>Line width = amount moved</span>
        </div>
      </State>
    </Panel>
  );
}

function AnalystWidget() {
  const q = useQuery({ queryKey: ["analyst-configured"], queryFn: () => api<{ configured: boolean }>("/api/analyst") });
  const parts = [
    ["Direct answer", "One clear sentence first."],
    ["Facts", "Each one cites the tool call it came from."],
    ["Metrics", "Values copied verbatim from tool results."],
    ["Transactions & wallets", "Only ids that appear in retrieved data."],
    ["Period", "The exact block-time window measured."],
    ["Interpretation", "Kept separate from the facts."],
    ["Unavailable", "What the index could not answer."],
  ];
  return (
    <Panel title="Anatomy of an answer" meta={q.data ? (q.data.configured ? "analyst online" : "not configured on this server") : undefined} href="/analyst">
      <ol className="relative space-y-3 border-l border-line pl-5">
        {parts.map(([t, d], i) => (
          <li key={t} className="relative">
            <span className={cn("absolute top-1.5 -left-[23.5px] size-2 rounded-full", i === 0 ? "bg-accent" : "bg-line-strong")} />
            <div className="text-sm font-medium text-ink">{t}</div>
            <div className="text-xs text-muted">{d}</div>
          </li>
        ))}
      </ol>
      <p className="mt-5 rounded-md bg-raised px-3 py-2.5 text-[11px] leading-relaxed text-faint hairline">This is the fixed structure every answer must follow, not a sample answer. Ask a real question on the analyst page.</p>
    </Panel>
  );
}

function AlertsWidget() {
  const types = [
    ["Wallet activity", "A watched address sends or receives a rune"],
    ["Whale transfer", "One transfer moves a set share of a rune's supply"],
    ["New etching", "A rune is etched, optionally matching a name or terms"],
    ["Concentration change", "Top-holder share shifts by a set number of points"],
    ["Volume spike", "Activity jumps a multiple above its baseline"],
    ["Wallet distributing", "A holder sheds a set share of their position"],
  ];
  return (
    <Panel title="Rule types" meta="evaluated on every indexed block" href="/alerts">
      <ul className="grid gap-2 sm:grid-cols-2">
        {types.map(([t, d]) => (
          <li key={t} className="rounded-md bg-raised p-3 hairline">
            <div className="text-sm font-medium">{t}</div>
            <div className="mt-1 text-xs leading-relaxed text-muted">{d}</div>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-faint">Delivered to <Badge>In-app</Badge><Badge>Webhook · HMAC signed</Badge><Badge>Telegram</Badge></div>
    </Panel>
  );
}

function WatchlistWidget() {
  return (
    <div className="card relative overflow-hidden p-8">
      <div className="rune-pattern pointer-events-none absolute inset-0 opacity-70" aria-hidden />
      <div className="relative">
        <Glyph name="othala" className="h-12 w-8 text-accent" strokeWidth={1.3} />
        <h3 className="mt-6 text-xl font-semibold">Keep your research in one place.</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">Use the Watch button on any rune, wallet or transaction to add it to a list. Lists show live indexed figures, and notes stay attached to what you were researching.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/register" className="inline-flex h-10 items-center rounded-md bg-accent px-4 text-sm font-medium text-accent-ink hover:bg-accent-strong">Create a free account</Link>
          <Link href="/login" className="inline-flex h-10 items-center rounded-md px-4 text-sm text-ink hairline hover:bg-raised">Sign in</Link>
        </div>
      </div>
    </div>
  );
}
