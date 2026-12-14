"use client";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, qs } from "@/lib/client";
import { ago, amount, compact, exactUnits, int, pct, sats, signedPct } from "@/lib/format";
import type { Activity, Holders, RuneDetail, RuneFlows, Series } from "@/lib/types";
import { ActivityTable } from "../activity-table";
import { RankBars, TimeChart } from "../charts";
import { NetFlowTable, WhaleTable } from "../flows";
import { Amount, TxLink, WalletLink } from "../entities";
import { AlertLink, NotesPanel, WatchButton } from "../research";
import { Badge, Button, Card, CopyButton, Empty, ErrorState, Rows, Segmented, Skeleton, Stat, Table, Td, Th, Unavailable } from "../ui";

export function RuneView({ id }: { id: string }) {
  const q = useQuery({ queryKey: ["rune", id], queryFn: () => api<RuneDetail>(`/api/runes/${encodeURIComponent(id)}`) });
  const [tab, setTab] = useState<"holders" | "activity" | "flows" | "distribution">("holders");
  if (q.isError) return <Card><ErrorState error={q.error} retry={() => q.refetch()} /></Card>;
  if (!q.data) return <div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-28" /><Skeleton className="h-64" /></div>;
  const { rune: r, terms, concentration: c } = q.data;
  const m = r.market;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {r.symbol && <span className="flex size-9 items-center justify-center rounded-md bg-raised text-lg shadow-[inset_0_0_0_1px_var(--color-line-strong)]">{r.symbol}</span>}
            <h1 className="break-all text-xl font-semibold tracking-tight">{r.spacedName}</h1>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="font-mono">{r.id}</span><CopyButton text={r.id} />
            <span>· Rune #{int(r.number)}</span>
            <span>· {r.id === "1:0" ? "genesis rune, defined by the protocol" : <>etched block {int(r.block)} ({ago(r.etchedAt)})</>}</span>
            {r.mintable ? <Badge tone={r.mintOpen ? "up" : "neutral"}>{r.mintOpen ? "mint open" : "mint closed"}</Badge> : <Badge>premine only</Badge>}
            {r.turbo && <Badge tone="info">turbo</Badge>}
            {r.cenotaph && <Badge tone="down" title="Etched in a cenotaph: no supply was created">cenotaph</Badge>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <AlertLink type="WHALE_TRANSFER" target={r.id} />
          <WatchButton kind="RUNE" refId={r.id} label={r.spacedName} />
        </div>
      </div>

      {!r.complete && (
        <div className="card border-l-2 border-warn px-4 py-3 text-xs leading-relaxed text-muted">
          <span className="font-medium text-warn">Partial history.</span> This rune was etched before the index window began, so balances, holder counts and supply below cover only activity inside the window. Run the indexer in full mode for exact figures.
        </div>
      )}

      <div className="card grid grid-cols-2 gap-x-6 gap-y-5 p-5 sm:grid-cols-4 lg:grid-cols-8">
        <Stat label="Holders" value={int(r.holders)} />
        <Stat label="Circulating" value={amount(r.circulating, r.divisibility)} hint={exactUnits(r.circulating, r.divisibility)} />
        <Stat label="Max supply" value={amount(r.maxSupply, r.divisibility)} hint={exactUnits(r.maxSupply, r.divisibility)} />
        <Stat label="Premine" value={amount(r.premine, r.divisibility)} sub={Number(r.maxSupply) > 0 ? pct(Number(r.premine) / Number(r.maxSupply), 1) + " of max" : undefined} />
        <Stat label="Mints" value={int(Number(r.mints))} sub={r.cap ? `cap ${compact(Number(r.cap))}` : r.mintable ? "uncapped" : undefined} />
        <Stat label="Burned" value={amount(r.burned, r.divisibility)} />
        <Stat label="Top-10 share" value={pct(c.top10Share, 1)} sub={`Gini ${c.gini.toFixed(2)}`} />
        <Stat label="Price" value={m?.priceSats != null ? `${compact(m.priceSats)} sats` : "—"} sub={m ? (m.change24h !== null ? signedPct(m.change24h) + " 24h" : `via ${m.source}`) : "no market data"} />
      </div>

      <RuneChart id={r.id} />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card title={<Segmented size="sm" value={tab} onChange={setTab} options={[{ value: "holders", label: "Holders" }, { value: "activity", label: "Activity" }, { value: "flows", label: "Accumulation & distribution" }, { value: "distribution", label: "Distribution" }]} />}>
            {tab === "holders" && <HoldersTab id={r.id} divisibility={r.divisibility} symbol={r.symbol} />}
            {tab === "activity" && <ActivityTab id={r.id} />}
            {tab === "flows" && <FlowsTab id={r.id} />}
            {tab === "distribution" && (
              <div className="space-y-5">
                <RankBars rows={q.data.distribution.map((b) => ({ label: `${b.label} of supply`, value: b.holders, sub: `${pct(b.share, 1)} held` }))} format={(v) => `${int(v)} holders`} />
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <Stat label="Top holder" value={pct(c.top1Share, 1)} />
                  <Stat label="Top 10" value={pct(c.top10Share, 1)} />
                  <Stat label="Gini" value={c.gini.toFixed(3)} hint="0 = equal balances, 1 = one holder has everything" />
                  <Stat label="HHI" value={c.hhi.toFixed(4)} hint="Herfindahl–Hirschman index of balances" />
                </div>
                {q.data.snapshots.length >= 2 && (
                  <TimeChart height={160} format={(v) => int(v)} series={[{ key: "h", label: "Holders", color: "#b8903f", kind: "line", points: q.data.snapshots.map((s) => ({ t: s.takenAt, v: s.holders })) }]} />
                )}
              </div>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Etching & terms">
            <dl className="space-y-2 text-xs">
              <Row k="Etching tx"><TxLink txid={r.etchingTx} /></Row>
              {q.data.commitTx && <Row k="Commit tx"><TxLink txid={q.data.commitTx} /></Row>}
              {r.commitFunder && <Row k="Commit funded by"><WalletLink owner={r.commitFunder} /></Row>}
              <Row k="Divisibility">{r.divisibility}</Row>
              <Row k="Mint amount">{terms.amount ? <Amount raw={terms.amount} divisibility={r.divisibility} symbol={r.symbol} /> : "—"}</Row>
              <Row k="Cap">{terms.cap ? int(Number(terms.cap)) : "—"}</Row>
              <Row k="Mint window">{terms.mintStart || terms.mintEnd ? `${terms.mintStart ? int(Number(terms.mintStart)) : "etching"} → ${terms.mintEnd ? int(Number(terms.mintEnd)) : "open"}` : r.mintable ? "No height limits" : "—"}</Row>
              {r.mintProgress !== null && <Row k="Mint progress">{pct(r.mintProgress, 1)}</Row>}
              <Row k="Transactions">{int(r.txCount)}</Row>
              <Row k="Last activity">{r.lastActivity ? `block ${int(r.lastActivity)}` : "—"}</Row>
            </dl>
          </Card>
          <Card title="Market" sub={m ? `Source: ${m.source} · ${ago(m.fetchedAt)}` : undefined}>
            {!m ? <Unavailable title="No market quote">The market provider has no current quote for this rune, or no provider is configured. Onchain data is unaffected.</Unavailable> : (
              <div className="grid grid-cols-2 gap-4">
                <Stat label="Price" value={m.priceSats != null ? `${compact(m.priceSats)} sats` : "—"} sub={m.change24h !== null ? `${signedPct(m.change24h)} 24h` : "24h change needs a day of quotes"} />
                <Stat label="Market cap" value={sats(m.marketCapSats)} sub={q.data.btcUsd && m.marketCapSats ? `≈ $${compact((m.marketCapSats / 1e8) * q.data.btcUsd.usd)}` : undefined} />
                <Stat label="Volume 24h" value={sats(m.volume24hSats)} />
                <Stat label="Listings" value={int(m.listings)} />
              </div>
            )}
          </Card>
          <NotesPanel subject={`rune:${r.id}`} />
        </div>
      </div>
    </div>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3"><dt className="text-faint">{k}</dt><dd className="tnum min-w-0 truncate text-right text-ink">{children}</dd></div>;
}

function RuneChart({ id }: { id: string }) {
  const [bucket, setBucket] = useState<"hour" | "day">("hour");
  const [metric, setMetric] = useState<"txs" | "wallets" | "mints">("txs");
  const q = useQuery({ queryKey: ["rune-series", id, bucket], queryFn: () => api<Series>(`/api/runes/${encodeURIComponent(id)}/series${qs({ bucket, points: bucket === "hour" ? 72 : 60 })}`) });
  const series = useMemo(() => {
    const p = q.data?.points ?? [];
    const label = { txs: "Transactions", wallets: "Active wallets", mints: "Mints" }[metric];
    return [{ key: metric, label, color: "#b8903f", kind: "bar" as const, points: p.map((x) => ({ t: x.t, v: x[metric] })) }];
  }, [q.data, metric]);
  return (
    <Card
      title="Onchain activity"
      sub={q.data ? `${bucket === "hour" ? "Hourly" : "Daily"} to block time ${new Date(q.data.to).toUTCString().slice(5, 22)} UTC` : undefined}
      action={<><Segmented size="sm" value={metric} onChange={setMetric} options={[{ value: "txs", label: "Txs" }, { value: "wallets", label: "Wallets" }, { value: "mints", label: "Mints" }]} /><Segmented size="sm" value={bucket} onChange={setBucket} options={[{ value: "hour", label: "1H" }, { value: "day", label: "1D" }]} /></>}
    >
      {q.isError ? <ErrorState error={q.error} /> : !q.data ? <Skeleton className="h-[220px]" /> : q.data.points.length === 0 ? <Empty title="No activity for this rune in the charted period" /> : <TimeChart series={series} format={(v) => compact(v)} />}
    </Card>
  );
}

function HoldersTab({ id, divisibility, symbol }: { id: string; divisibility: number; symbol: string | null }) {
  const [page, setPage] = useState(0);
  const q = useQuery({ queryKey: ["holders", id, page], queryFn: () => api<Holders>(`/api/runes/${encodeURIComponent(id)}/holders${qs({ limit: 50, offset: page * 50 })}`) });
  if (q.isError) return <ErrorState error={q.error} />;
  if (!q.data) return <Rows n={10} />;
  if (!q.data.items.length) return <Empty title="No holders with a positive balance" />;
  return (
    <>
      <Table>
        <thead><tr><Th>#</Th><Th>Wallet</Th><Th right>Balance</Th><Th right>Share</Th><Th right>Txs</Th><Th right>First seen</Th><Th right>Last active</Th></tr></thead>
        <tbody>
          {q.data.items.map((h) => (
            <tr key={h.owner} className="hover:bg-hover/40">
              <Td className="tnum text-xs text-faint">{h.rank}</Td>
              <Td><WalletLink owner={h.owner} /></Td>
              <Td right><Amount raw={h.balance} divisibility={divisibility} symbol={symbol} /></Td>
              <Td right>{pct(h.share)}</Td>
              <Td right>{h.txCount}</Td>
              <Td right className="text-xs text-muted">{int(h.firstHeight)}</Td>
              <Td right className="text-xs text-muted">{int(h.lastHeight)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <div className="mt-3 flex items-center justify-between text-xs text-muted">
        <span>{int(q.data.total)} holders</span>
        <div className="flex gap-2"><Button size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button><Button size="sm" disabled={(page + 1) * 50 >= q.data.total} onClick={() => setPage(page + 1)}>Next</Button></div>
      </div>
    </>
  );
}

function ActivityTab({ id }: { id: string }) {
  const [kind, setKind] = useState<"" | "transfer" | "mint" | "burn" | "etch">("");
  const [before, setBefore] = useState<string[]>([]);
  const cur = before.at(-1);
  const q = useQuery({ queryKey: ["rune-activity", id, kind, cur], queryFn: () => api<Activity>(`/api/runes/${encodeURIComponent(id)}/activity${qs({ kind, limit: 30, before: cur })}`) });
  return (
    <div>
      <div className="mb-3"><Segmented size="sm" value={kind} onChange={(k) => { setKind(k); setBefore([]); }} options={[{ value: "", label: "All" }, { value: "transfer", label: "Transfers" }, { value: "mint", label: "Mints" }, { value: "burn", label: "Burns" }, { value: "etch", label: "Etching" }]} /></div>
      {q.isError ? <ErrorState error={q.error} /> : !q.data ? <Rows n={10} /> : q.data.items.length === 0 ? <Empty title="No matching transactions" /> : (
        <>
          <ActivityTable items={q.data.items} showRune={false} />
          <div className="mt-3 flex justify-end gap-2">
            <Button size="sm" disabled={!before.length} onClick={() => setBefore((b) => b.slice(0, -1))}>Newer</Button>
            <Button size="sm" disabled={!q.data.nextBefore} onClick={() => setBefore((b) => [...b, q.data!.nextBefore!])}>Older</Button>
          </div>
        </>
      )}
    </div>
  );
}

function FlowsTab({ id }: { id: string }) {
  const [hours, setHours] = useState<"24" | "72" | "168">("24");
  const q = useQuery({ queryKey: ["rune-flows", id, hours], queryFn: () => api<RuneFlows>(`/api/runes/${encodeURIComponent(id)}/flows${qs({ hours })}`) });
  return (
    <div className="space-y-5">
      <Segmented size="sm" value={hours} onChange={setHours} options={[{ value: "24", label: "24h" }, { value: "72", label: "3d" }, { value: "168", label: "7d" }]} />
      {q.isError ? <ErrorState error={q.error} /> : !q.data ? <Rows n={8} /> : (
        <>
          <section>
            <h3 className="mb-1 text-xs font-medium text-muted">Concentration change</h3>
            {q.data.change.previous ? (
              <div className="grid grid-cols-3 gap-4 text-sm">
                <Stat label="Holders" value={int(q.data.change.current.holders)} sub={`${q.data.change.change!.holders >= 0 ? "+" : ""}${q.data.change.change!.holders} since block ${int(q.data.change.previous.height)}`} />
                <Stat label="Top-10 share" value={pct(q.data.change.current.top10Share, 1)} sub={`${q.data.change.change!.top10Share >= 0 ? "+" : ""}${(q.data.change.change!.top10Share * 100).toFixed(2)} pp`} />
                <Stat label="Gini" value={q.data.change.current.gini.toFixed(3)} sub={`${q.data.change.change!.gini >= 0 ? "+" : ""}${q.data.change.change!.gini.toFixed(3)}`} />
              </div>
            ) : <p className="text-xs text-faint">{"reason" in q.data.change ? q.data.change.reason : ""}</p>}
          </section>
          <section><h3 className="mb-1 text-xs font-medium text-muted">Accumulating wallets</h3><NetFlowTable data={q.data.accumulating} direction="in" showRune={false} /></section>
          <section><h3 className="mb-1 text-xs font-medium text-muted">Distributing wallets</h3><NetFlowTable data={q.data.distributing} direction="out" showRune={false} /></section>
          <section><h3 className="mb-1 text-xs font-medium text-muted">Largest transfers</h3><WhaleTable data={q.data.whales} showRune={false} /></section>
        </>
      )}
    </div>
  );
}
