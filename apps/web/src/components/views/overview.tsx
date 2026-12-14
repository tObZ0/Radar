"use client";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowDown, ArrowUp, Settings2 } from "lucide-react";
import { api } from "@/lib/client";
import { ago, etchedAgo, compact, dateTime, int, pct, sats, signedPct, usd } from "@/lib/format";
import type { Overview } from "@/lib/types";
import { WIDGETS, type WidgetId } from "@/lib/widgets";
import { TimeChart } from "../charts";
import { BlockRing, BlockTable, RingLegend } from "../block-ring";
import { Eyebrow } from "../brand";
import { Amount, CoverageNote, RuneLink, TxLink } from "../entities";
import { useMe } from "../providers";
import { Badge, Button, Card, Empty, ErrorState, PageHeader, Rows, Segmented, Skeleton, Stat, Table, Td, Th, Unavailable } from "../ui";

const DEFAULT: WidgetId[] = WIDGETS.map((w) => w.id);
const LOCAL_KEY = "rl.dashboard.widgets";

function useLayout() {
  const me = useMe();
  const qc = useQueryClient();
  const [local, setLocal] = useState<WidgetId[] | null>(() => {
    if (typeof window === "undefined") return null;
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "null"); } catch { return null; }
  });
  const saved = me.data?.user?.preferences.dashboard?.widgets as WidgetId[] | undefined;
  const widgets = (saved ?? local ?? DEFAULT).filter((w) => DEFAULT.includes(w));
  const save = useMutation({
    mutationFn: async (next: WidgetId[]) => {
      if (me.data?.user) await api("/api/me", { method: "PATCH", body: { dashboard: { widgets: next } } });
      else { localStorage.setItem(LOCAL_KEY, JSON.stringify(next)); setLocal(next); }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
  return { widgets, save, persisted: me.data?.user ? "account" : "browser" };
}

export function OverviewView() {
  const q = useQuery({ queryKey: ["overview"], queryFn: () => api<Overview>("/api/overview") });
  const { widgets, save, persisted } = useLayout();
  const [editing, setEditing] = useState(false);
  const d = q.data;

  const body: Record<WidgetId, React.ReactNode> = {
    cast: <CastWidget />,
    kpis: <Kpis d={d} />,
    activity: <ActivityWidget d={d} />,
    trending: <TrendingWidget d={d} />,
    whales: <WhalesWidget d={d} />,
    etchings: <EtchingsWidget d={d} />,
    unusual: <UnusualWidget d={d} />,
    movers: <MoversWidget d={d} />,
  };
  const wide: WidgetId[] = ["cast", "kpis", "activity"];

  return (
    <div>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">Dashboard {d?.index && <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-0.5 text-[11px] font-normal tracking-normal text-muted hairline"><span className="rc-live-dot size-1.5 rounded-full bg-up" />Live</span>}</span>}
        sub={d?.index ? <>Runes activity from the platform&apos;s own index · window ends at block {int(d.index.height)} ({ago(d.index.time)}){d.index.mode === "window" && <> · indexing from block {int(d.index.startHeight)}</>}</> : "Runes activity from the platform's own index"}
        actions={<Button size="sm" variant="ghost" onClick={() => setEditing((e) => !e)}><Settings2 className="size-3.5" /> Customize</Button>}
      />
      {editing && <Customize widgets={widgets} onSave={(w) => save.mutate(w)} saving={save.isPending} persisted={persisted} onClose={() => setEditing(false)} />}
      {q.isError && <Card><ErrorState error={q.error} retry={() => q.refetch()} /></Card>}
      {d && !d.index && <Card><Unavailable title="The index has not started yet">Start the worker (<code className="font-mono">pnpm dev:worker</code>) to begin indexing blocks. Nothing is shown until real blocks are indexed.</Unavailable></Card>}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {widgets.map((id, i) => (
          <motion.div key={id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03, duration: 0.25 }} className={wide.includes(id) ? "xl:col-span-2" : ""}>
            {body[id]}
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function Customize({ widgets, onSave, saving, persisted, onClose }: { widgets: WidgetId[]; onSave: (w: WidgetId[]) => void; saving: boolean; persisted: string; onClose: () => void }) {
  const [list, setList] = useState<WidgetId[]>(widgets);
  const move = (i: number, d: number) => setList((l) => { const n = [...l]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x!); return n; });
  return (
    <Card title="Customize dashboard" sub={`Choose and order widgets. Saved to your ${persisted}.`} className="mb-4" action={<><Button size="sm" variant="ghost" onClick={onClose}>Close</Button><Button size="sm" variant="primary" loading={saving} onClick={() => { onSave(list); onClose(); }}>Save layout</Button></>}>
      <div className="grid gap-2 md:grid-cols-2">
        {WIDGETS.map((w) => {
          const i = list.indexOf(w.id);
          const on = i >= 0;
          return (
            <div key={w.id} className="flex items-center gap-3 rounded-md bg-bg px-3 py-2 shadow-[inset_0_0_0_1px_var(--color-line)]">
              <input type="checkbox" checked={on} onChange={() => setList((l) => (on ? l.filter((x) => x !== w.id) : [...l, w.id]))} className="accent-[var(--color-accent)]" aria-label={`Show ${w.name}`} />
              <div className="min-w-0 flex-1">
                <div className="text-sm">{w.name}</div>
                <div className="truncate text-xs text-faint">{w.description}</div>
              </div>
              {on && <span className="tnum text-xs text-faint">#{i + 1}</span>}
              <button disabled={!on || i === 0} onClick={() => move(i, -1)} className="text-faint hover:text-ink disabled:opacity-30" aria-label="Move up"><ArrowUp className="size-3.5" /></button>
              <button disabled={!on || i === list.length - 1} onClick={() => move(i, 1)} className="text-faint hover:text-ink disabled:opacity-30" aria-label="Move down"><ArrowDown className="size-3.5" /></button>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function Kpis({ d }: { d?: Overview }) {
  const t = d?.totals;
  return (
    <div className="card grid grid-cols-2 gap-x-6 gap-y-5 p-5 sm:grid-cols-3 lg:grid-cols-6">
      {!t ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12" />) : (
        <>
          <Stat label="Runes indexed" value={int(t.runes)} sub={`${int(t.completeRunes)} with full history`} hint="Runes seen in indexed blocks. 'Full history' = etched inside the indexed range." />
          <Stat label="Etchings · 24h" value={int(t.etchings24h)} />
          <Stat label="Rune txs · 24h" value={int(t.runeTxs24h)} hint="Transactions with a rune balance change, in the 24h before the latest indexed block" />
          <Stat label="Mints · 24h" value={int(t.mints24h)} />
          <Stat label="Transfers · 24h" value={int(t.transfers24h)} />
          <Stat label="Active wallets · 24h" value={int(t.activeWallets24h)} sub={d?.btcUsd ? `BTC ${usd(d.btcUsd.usd)}` : "BTC price unavailable"} />
        </>
      )}
    </div>
  );
}

const S1 = "#b8903f", S2 = "#338ced", S3 = "#00a888";

function ActivityWidget({ d }: { d?: Overview }) {
  const [metric, setMetric] = useState<"txs" | "kinds" | "wallets">("txs");
  const series = useMemo(() => {
    const p = d?.series.points ?? [];
    if (metric === "txs") return [{ key: "txs", label: "Rune transactions", color: S1, kind: "bar" as const, points: p.map((x) => ({ t: x.t, v: x.txs })) }];
    if (metric === "wallets") return [{ key: "w", label: "Active wallets", color: S1, kind: "bar" as const, points: p.map((x) => ({ t: x.t, v: x.wallets })) }];
    return [
      { key: "m", label: "Mints", color: S2, kind: "line" as const, points: p.map((x) => ({ t: x.t, v: x.mints })) },
      { key: "t", label: "Transfers", color: S3, kind: "line" as const, points: p.map((x) => ({ t: x.t, v: x.transfers })) },
    ];
  }, [d, metric]);
  return (
    <Card title="Onchain activity" sub="Hourly, 48h to the latest indexed block" action={<Segmented size="sm" value={metric} onChange={setMetric} options={[{ value: "txs", label: "Transactions" }, { value: "kinds", label: "Mints vs transfers" }, { value: "wallets", label: "Wallets" }]} />}>
      {!d ? <Skeleton className="h-[220px]" /> : d.series.points.length < 2 ? <Empty title="Not enough indexed history yet">The chart appears once at least two hours of blocks are indexed.</Empty> : <TimeChart series={series} format={(v) => compact(v)} />}
    </Card>
  );
}

function TrendingWidget({ d }: { d?: Overview }) {
  return (
    <Card title="Trending runes" sub="Transactions in the last 24h vs the 24h before">
      {!d ? <Rows /> : d.trending.length === 0 ? <Empty title="No rune activity in the last 24h of indexed blocks" /> : (
        <Table>
          <thead><tr><Th>Rune</Th><Th right>Txs 24h</Th><Th right>Prior 24h</Th><Th right>Holders</Th></tr></thead>
          <tbody>
            {d.trending.slice(0, 8).map((r) => (
              <tr key={r.id} className="hover:bg-hover/40">
                <Td><div className="flex items-center gap-2"><RuneLink id={r.id} name={r.spacedName} symbol={r.symbol} className="max-w-[240px]" /><CoverageNote complete={r.complete} /></div></Td>
                <Td right>{int(r.activity24h.txs)}</Td>
                <Td right className="text-muted">{int(r.activity24h.prevTxs)}</Td>
                <Td right>{int(r.holders)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

function WhalesWidget({ d }: { d?: Overview }) {
  return (
    <Card title="Largest transfers" sub="Single transfers of ≥0.1% of a rune's supply, runes with ≥10 holders, 24h">
      {!d ? <Rows /> : d.whales.items.length === 0 ? <Empty title="No transfer of ≥0.1% of supply in a rune with ≥10 holders in this window" /> : (
        <Table>
          <thead><tr><Th>Rune</Th><Th right>Amount</Th><Th right>Of supply</Th><Th>Tx</Th></tr></thead>
          <tbody>
            {d.whales.items.map((t) => (
              <tr key={t.txid + t.runeId} className="hover:bg-hover/40">
                <Td><RuneLink id={t.runeId} name={t.spacedName} symbol={t.symbol} showId={false} className="max-w-[200px]" /></Td>
                <Td right><Amount raw={t.moved} divisibility={t.divisibility} symbol={t.symbol} /></Td>
                <Td right>{pct(t.shareOfSupply)}</Td>
                <Td><TxLink txid={t.txid} /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

function EtchingsWidget({ d }: { d?: Overview }) {
  return (
    <Card title="Latest etchings" action={<a href="/etchings" className="text-xs text-muted hover:text-accent">Monitor →</a>}>
      {!d ? <Rows /> : d.etchings.items.length === 0 ? <Empty title="No etchings indexed yet" /> : (
        <Table>
          <thead><tr><Th>Rune</Th><Th>Terms</Th><Th right>Holders</Th><Th right>Etched</Th></tr></thead>
          <tbody>
            {d.etchings.items.map((r) => (
              <tr key={r.id} className="hover:bg-hover/40">
                <Td><RuneLink id={r.id} name={r.spacedName} symbol={r.symbol} className="max-w-[240px]" /></Td>
                <Td>{r.mintable ? <Badge tone={r.mintOpen ? "up" : "neutral"}>{r.mintOpen ? "mint open" : "mint closed"}</Badge> : <Badge>premine only</Badge>}</Td>
                <Td right>{int(r.holders)}</Td>
                <Td right className="text-xs text-muted">{etchedAgo(r)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

function UnusualWidget({ d }: { d?: Overview }) {
  return (
    <Card title="Unusual activity" sub={d ? `Last 6h vs baseline rate · ${d.unusual.method}` : undefined}>
      {!d ? <Rows /> : d.unusual.items.length === 0 ? <Empty title="No rune is running ≥3× its baseline right now" /> : (
        <Table>
          <thead><tr><Th>Rune</Th><Th right>Txs 6h</Th><Th right>Expected</Th><Th right>Multiple</Th><Th right>Wallets</Th></tr></thead>
          <tbody>
            {d.unusual.items.map((r) => (
              <tr key={r.runeId} className="hover:bg-hover/40">
                <Td><RuneLink id={r.runeId} name={r.spacedName} symbol={r.symbol} showId={false} className="max-w-[220px]" /></Td>
                <Td right>{int(r.recentTxs)}</Td>
                <Td right className="text-muted">{r.expectedTxs}</Td>
                <Td right>{r.newRune ? <Badge tone="accent">new</Badge> : `${r.multiple!.toFixed(1)}×`}</Td>
                <Td right>{int(r.wallets)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

function MoversWidget({ d }: { d?: Overview }) {
  const m = d?.movers;
  return (
    <Card title="Market movers" sub={d?.market ? `${d.market.quotedRunes} runes quoted · market cap ${sats(d.market.marketCapSats)}` : "24h price change from the configured market provider"}>
      {!m ? <Rows /> : !m.available ? <Unavailable title="Market data unavailable">{m.reason} Onchain figures elsewhere are unaffected.</Unavailable> : (
        <div className="grid gap-4 sm:grid-cols-2">
          {([["Gainers", m.gainers], ["Losers", m.losers]] as const).map(([label, rows]) => (
            <div key={label}>
              <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">{label}</div>
              {rows.length === 0 ? <div className="text-xs text-faint">None</div> : rows.map((r) => (
                <div key={r.id} className="flex items-center justify-between py-1 text-sm">
                  <RuneLink id={r.id} name={r.spacedName} symbol={r.symbol} showId={false} className="max-w-[150px]" />
                  <span className={`tnum ${r.change24h >= 0 ? "text-up" : "text-down"}`}>{signedPct(r.change24h)}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {d?.btcUsd && <div className="mt-3 text-[11px] text-faint">BTC/USD {usd(d.btcUsd.usd)} · {d.btcUsd.source} · {dateTime(d.btcUsd.at)}</div>}
    </Card>
  );
}

function CastWidget() {
  return (
    <Card bodyClass="p-0">
      <div className="grid lg:grid-cols-[minmax(300px,420px)_1fr]">
        <div className="relative border-b border-line p-5 lg:border-r lg:border-b-0">
          <div className="rune-pattern fade-edges pointer-events-none absolute inset-0" aria-hidden />
          <div className="relative">
            <Eyebrow>Block ring</Eyebrow>
            <BlockRing count={36} className="mx-auto mt-2 max-w-[380px]" />
            <RingLegend className="mt-1 justify-center" />
          </div>
        </div>
        <div className="flex min-w-0 flex-col p-5">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-ink">Latest indexed blocks</h2>
            <p className="mt-0.5 text-xs text-muted">The ring shows the last 36 blocks (about six hours), newest at the top. Bar length is the block&apos;s rune transactions; hover a bar to read it.</p>
          </div>
          <BlockTable count={8} />
        </div>
      </div>
    </Card>
  );
}
