"use client";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, HelpCircle } from "lucide-react";
import { api, qs } from "@/lib/client";
import { int, pct, sats, usd } from "@/lib/format";
import type { WalletActivity, WalletProfile } from "@/lib/types";
import { ActivityTable } from "../activity-table";
import { TimeChart } from "../charts";
import { Amount, CoverageNote, RuneLink, TxLink } from "../entities";
import { AlertLink, NotesPanel, WatchButton } from "../research";
import { Badge, Button, Card, CopyButton, Empty, ErrorState, Rows, Skeleton, Stat, Table, Td, Th, Unavailable } from "../ui";

type Label = WalletProfile["classification"]["labels"][number];

export function useWallet(address: string) {
  return useQuery({ queryKey: ["wallet", address], queryFn: () => api<WalletProfile>(`/api/wallets/${encodeURIComponent(address)}`), enabled: !!address });
}

export function LabelChip({ l }: { l: Label }) {
  return <Badge tone="accent" title={l.criteria}>{l.name} <span className="tnum text-accent/70">{l.score}</span></Badge>;
}

export function WalletView({ address }: { address: string }) {
  const q = useWallet(address);
  if (q.isError) return <Card><ErrorState error={q.error} retry={() => q.refetch()} /></Card>;
  if (!q.data) return <div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-28" /><Skeleton className="h-64" /></div>;
  const w = q.data;
  const s = w.summary;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] font-medium uppercase tracking-wider text-faint">Wallet</div>
          <div className="mt-1 flex items-center gap-2"><h1 className="break-all font-mono text-base text-ink">{w.address}</h1><CopyButton text={w.address} /></div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {w.classification.labels.length ? w.classification.labels.map((l) => <LabelChip key={l.label} l={l} />) : <span className="text-xs text-faint">No behavioral label met its criteria.</span>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <AlertLink type="WALLET_ACTIVITY" target={w.address} />
          <WatchButton kind="WALLET" refId={w.address} />
        </div>
      </div>
      {w.partialCoverage && (
        <div className="card border-l-2 border-warn px-4 py-3 text-xs leading-relaxed text-muted">
          <span className="font-medium text-warn">Partial coverage.</span> {w.index?.mode === "window" ? `The index covers blocks ${int(w.index.startHeight)}–${int(w.index.height)}. Activity before that is not included.` : "Some positions are in runes etched before the indexed range."}
        </div>
      )}
      <div className="card grid grid-cols-2 gap-x-6 gap-y-5 p-5 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Runes held" value={int(s.runesHeld)} sub={`${int(s.runesTouched)} ever touched`} />
        <Stat label="Rune txs" value={int(s.txCount)} sub={`${int(w.classification.metrics.txCount7d)} in last ~7d`} />
        <Stat label="First seen" value={s.firstSeen ? `#${int(s.firstSeen)}` : "—"} />
        <Stat label="Last active" value={s.lastSeen ? `#${int(s.lastSeen)}` : "—"} />
        <Stat label="Portfolio value" value={s.portfolio ? sats(s.portfolio.valueSats) : "—"} sub={s.portfolio ? `${s.portfolio.valueUsd !== null ? usd(s.portfolio.valueUsd) + " · " : ""}${s.portfolio.valuedPositions} of ${s.portfolio.valuedPositions + s.portfolio.unvaluedPositions} priced` : "no market quotes for these runes"} />
        <Stat label="Measured flow value" value={w.performance.available ? sats(w.performance.inflowValueSats - w.performance.outflowValueSats) : "—"} sub={w.performance.available ? `${w.performance.pricedEvents} priced / ${w.performance.unpricedEvents} unpriced events` : "not measurable"} hint={w.performance.available ? w.performance.note : w.performance.reason} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card title="Positions" sub="Current balances in indexed runes">
            {w.positions.length === 0 ? <Empty title="No current rune balances" /> : (
              <Table>
                <thead><tr><Th>Rune</Th><Th right>Balance</Th><Th right>Share</Th><Th right>Rank</Th><Th right>Value</Th><Th right>Since</Th></tr></thead>
                <tbody>
                  {w.positions.map((p) => (
                    <tr key={p.runeId} className="hover:bg-hover/40">
                      <Td><div className="flex items-center gap-2"><RuneLink id={p.runeId} name={p.spacedName} symbol={p.symbol} className="max-w-[260px]" /><CoverageNote complete={p.complete} /></div></Td>
                      <Td right><Amount raw={p.balance} divisibility={p.divisibility} symbol={p.symbol} /></Td>
                      <Td right>{pct(p.share)}</Td>
                      <Td right>{p.rank ? `#${int(p.rank)}` : "—"}</Td>
                      <Td right>{p.valueSats !== null ? sats(p.valueSats) : <span className="text-faint">no quote</span>}</Td>
                      <Td right className="text-xs text-muted">{int(p.firstHeight)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
          <WalletTimeline w={w} />
          <Card title="Entry & exit by rune" sub="Total received vs sent per rune, from indexed balance changes">
            {w.flows.length === 0 ? <Empty title="No indexed rune flows" /> : (
              <Table>
                <thead><tr><Th>Rune</Th><Th right>Received</Th><Th right>Sent</Th><Th right>In / out txs</Th><Th right>First → last block</Th></tr></thead>
                <tbody>
                  {w.flows.map((f) => (
                    <tr key={f.runeId} className="hover:bg-hover/40">
                      <Td><RuneLink id={f.runeId} name={f.spacedName} symbol={f.symbol} className="max-w-[240px]" /></Td>
                      <Td right><Amount raw={f.acquired} divisibility={f.divisibility} /></Td>
                      <Td right><Amount raw={f.disposed} divisibility={f.divisibility} /></Td>
                      <Td right>{f.inTxs} / {f.outTxs}</Td>
                      <Td right className="text-xs text-muted">{int(f.firstHeight)} → {int(f.lastHeight)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
          <WalletActivityCard address={w.address} />
        </div>
        <div className="space-y-4">
          <Classification w={w} />
          <Card title="Performance" sub="Only where market quotes exist near each transfer">
            {w.performance.available ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-4">
                  <Stat label="Inflow value" value={sats(w.performance.inflowValueSats)} />
                  <Stat label="Outflow value" value={sats(w.performance.outflowValueSats)} />
                </div>
                <p className="text-[11px] leading-relaxed text-faint">{w.performance.note}</p>
              </div>
            ) : <Unavailable title="Not measurable">{w.performance.reason}</Unavailable>}
          </Card>
          <NotesPanel subject={`wallet:${w.address}`} />
        </div>
      </div>
    </div>
  );
}

function Classification({ w }: { w: WalletProfile }) {
  const [open, setOpen] = useState<string | null>(w.classification.labels[0]?.label ?? null);
  return (
    <Card title="Behavioral classification" sub="Rule-based. Each label lists the criteria it met and the transactions behind it.">
      <div className="space-y-2">
        {w.classification.labels.map((l) => (
          <div key={l.label} className="rounded-md bg-bg shadow-[inset_0_0_0_1px_var(--color-line)]">
            <button className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left" onClick={() => setOpen(open === l.label ? null : l.label)} aria-expanded={open === l.label}>
              <span className="flex items-center gap-2 text-sm">{open === l.label ? <ChevronDown className="size-3.5 text-faint" /> : <ChevronRight className="size-3.5 text-faint" />}{l.name}</span>
              <span className="tnum text-xs text-accent">score {l.score}</span>
            </button>
            {open === l.label && (
              <div className="space-y-2 border-t border-line px-3 py-2.5 text-xs">
                <p className="text-muted">{l.criteria}</p>
                <ul className="space-y-1.5">
                  {l.evidence.map((e, i) => (
                    <li key={i} className="text-faint">
                      <span className="text-muted">{e.text}</span>
                      {e.txid && <span className="ml-1.5"><TxLink txid={e.txid} /></span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ))}
        {w.classification.unevaluable.length > 0 && (
          <div className="pt-1">
            <div className="mb-1.5 flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-faint"><HelpCircle className="size-3" />Could not evaluate</div>
            <ul className="space-y-1 text-xs text-faint">
              {w.classification.unevaluable.map((u) => <li key={u.label}><span className="text-muted">{u.name}:</span> {u.reason}</li>)}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}

function WalletTimeline({ w }: { w: WalletProfile }) {
  const series = useMemo(() => [
    { key: "in", label: "Receives", color: "#338ced", kind: "bar" as const, points: w.timeline.map((t) => ({ t: t.day + "T00:00:00Z", v: t.inflows })) },
    { key: "out", label: "Sends", color: "#00a888", kind: "line" as const, points: w.timeline.map((t) => ({ t: t.day + "T00:00:00Z", v: t.outflows })) },
  ], [w.timeline]);
  if (w.timeline.length < 2) return null;
  return <Card title="Activity timeline" sub="Daily count of balance increases and decreases"><TimeChart height={180} series={series} /></Card>;
}

function WalletActivityCard({ address }: { address: string }) {
  const [before, setBefore] = useState<number[]>([]);
  const cur = before.at(-1);
  const q = useQuery({ queryKey: ["wallet-activity", address, cur], queryFn: () => api<WalletActivity>(`/api/wallets/${encodeURIComponent(address)}/activity${qs({ limit: 25, before: cur })}`) });
  return (
    <Card title="Recent activity">
      {q.isError ? <ErrorState error={q.error} /> : !q.data ? <Rows n={8} /> : q.data.items.length === 0 ? <Empty title="No indexed rune activity" /> : (
        <>
          <ActivityTable items={q.data.items} own />
          <div className="mt-3 flex justify-end gap-2">
            <Button size="sm" disabled={!before.length} onClick={() => setBefore((b) => b.slice(0, -1))}>Newer</Button>
            <Button size="sm" disabled={!q.data.nextBefore} onClick={() => setBefore((b) => [...b, q.data!.nextBefore!])}>Older</Button>
          </div>
        </>
      )}
    </Card>
  );
}
