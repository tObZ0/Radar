"use client";
import { useMemo, useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { AssetRef, Trade } from "@radar/dna";
import { useApi } from "@/lib/client/api";
import { useWallet } from "@/components/dna/wallet-context";
import { DemoBanner, TxLink } from "@/components/dna/bits";
import { CumulativeLine, PairedBars, SignedBars } from "@/components/charts/charts";
import { Badge, Button, ErrorNote, Input, Panel, PanelHeader, Segmented, Select, Skeleton, Stat, Table, Tip } from "@/components/ui/primitives";
import { cn, fmtAmount, fmtDate, fmtDuration, fmtNum, fmtUsd, pnlClass } from "@/lib/utils";

interface TradesResp {
  trades: Trade[];
  total: number;
  page: number;
  pageSize: number;
  aggregate: { count: number; buys: number; sells: number; buyUsd: number; sellUsd: number; realizedPnl: number | null; unpriced: number };
  tokens: AssetRef[];
  timeline: { period: string; buys: number; sells: number; buyUsd: number; sellUsd: number; pnl: number }[];
}

const toTs = (d: string, end = false) => (d ? Math.floor(new Date(`${d}T${end ? "23:59:59" : "00:00:00"}Z`).getTime() / 1000) : undefined);

export default function TradingPage() {
  const { profile: p, network, address } = useWallet();
  const [token, setToken] = useState("");
  const [side, setSide] = useState<"all" | "buy" | "sell">("all");
  const [outcome, setOutcome] = useState<"all" | "profitable" | "unprofitable">("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const qs = new URLSearchParams({ side, outcome, page: String(page), pageSize: "50" });
  if (token) qs.set("token", token);
  const f = toTs(from);
  const t = toTs(to, true);
  if (f) qs.set("from", String(f));
  if (t) qs.set("to", String(t));
  const q = useApi<TradesResp>(["trades", network, address, qs.toString()], `/api/profiles/${network}/${address}/trades?${qs}`, { placeholderData: keepPreviousData });
  const d = q.data;

  const cumulative = useMemo(() => {
    let acc = 0;
    return (d?.timeline ?? []).map((x) => ({ period: x.period, pnl: (acc += x.pnl) }));
  }, [d?.timeline]);
  const byToken = useMemo(
    () =>
      p.positions
        .filter((x) => x.realizedPnlUsd !== null && (!token || x.token.address === token))
        .reduce<Map<string, number>>((m, x) => m.set(x.token.symbol, (m.get(x.token.symbol) ?? 0) + x.realizedPnlUsd!), new Map()),
    [p.positions, token],
  );
  const pnlRows = [...byToken.entries()]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .slice(0, 12)
    .sort((a, b) => b.value - a.value);

  const reset = () => {
    setToken("");
    setSide("all");
    setOutcome("all");
    setFrom("");
    setTo("");
    setPage(1);
  };
  const set = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setPage(1);
  };

  return (
    <div className="space-y-4">
      {p.dataMode === "demo" ? <DemoBanner /> : null}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2.5" role="group" aria-label="Filters">
        <Select aria-label="Token" value={token} onChange={(e) => set(setToken)(e.target.value)} className="w-[150px]">
          <option value="">All tokens</option>
          {(d?.tokens ?? []).map((x) => (
            <option key={x.address} value={x.address}>
              {x.symbol}
            </option>
          ))}
        </Select>
        <Segmented value={side} onChange={set(setSide)} options={[{ value: "all", label: "All" }, { value: "buy", label: "Buys" }, { value: "sell", label: "Sells" }]} />
        <Segmented value={outcome} onChange={set(setOutcome)} options={[{ value: "all", label: "Any outcome" }, { value: "profitable", label: "Profitable" }, { value: "unprofitable", label: "Unprofitable" }]} />
        <div className="flex items-center gap-1.5 text-xs text-muted">
          <Input type="date" aria-label="From date" value={from} onChange={(e) => set(setFrom)(e.target.value)} className="w-[140px]" />
          <span>→</span>
          <Input type="date" aria-label="To date" value={to} onChange={(e) => set(setTo)(e.target.value)} className="w-[140px]" />
        </div>
        <Button size="sm" variant="ghost" onClick={reset} className="ml-auto">
          Reset
        </Button>
      </div>
      <p className="-mt-2 text-[11px] text-faint">Network: {p.network.name}. Outcome filters use the realised PnL of the sell (or of the buy&apos;s position once closed).</p>
      <ErrorNote error={q.error} />

      <div className="grid grid-cols-2 gap-4 rounded-lg border border-line bg-panel px-4 py-3.5 md:grid-cols-6">
        <Stat label="Trades" value={fmtNum(d?.aggregate.count)} sub={d ? `${d.aggregate.buys} buys · ${d.aggregate.sells} sells` : undefined} />
        <Stat label="Bought" value={fmtUsd(d?.aggregate.buyUsd)} />
        <Stat label="Sold" value={fmtUsd(d?.aggregate.sellUsd)} />
        <Stat label="Realized PnL" value={d?.aggregate.realizedPnl === null ? "n/a" : fmtUsd(d?.aggregate.realizedPnl, { sign: true })} tone={pnlClass(d?.aggregate.realizedPnl)} />
        <Stat label="Unpriced trades" value={fmtNum(d?.aggregate.unpriced)} sub="excluded from USD totals" />
        <Stat label="Profit factor" value={p.metrics.profitFactor.value === null ? "n/a" : p.metrics.profitFactor.value.toFixed(2)} sub="whole history" hint="Gross realised gains ÷ gross realised losses across all closed positions." />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel>
          <PanelHeader title="Volume over time" subtitle="USD value of filtered trades per period" />
          <div className="p-4">{q.isLoading ? <Skeleton className="h-[200px]" /> : d?.timeline.length ? <PairedBars data={d.timeline} a={{ key: "buyUsd", label: "Bought" }} b={{ key: "sellUsd", label: "Sold" }} /> : <p className="py-12 text-center text-xs text-muted">No trades match these filters.</p>}</div>
        </Panel>
        <Panel>
          <PanelHeader title="Cumulative realized PnL" subtitle="Running sum of realised PnL on filtered sells" />
          <div className="p-4">{q.isLoading ? <Skeleton className="h-[200px]" /> : cumulative.length ? <CumulativeLine data={cumulative} x="period" y="pnl" name="Cumulative PnL" height={222} /> : <p className="py-12 text-center text-xs text-muted">No realised PnL in range.</p>}</div>
        </Panel>
      </div>

      <Panel>
        <PanelHeader title="Realized PnL by token" subtitle="Largest twelve by absolute value (whole history, token filter applied)" />
        <div className="p-4">{pnlRows.length ? <SignedBars data={pnlRows} /> : <p className="py-8 text-center text-xs text-muted">No closed positions with known cost.</p>}</div>
      </Panel>

      <Panel>
        <PanelHeader
          title="Trades"
          subtitle={d ? `${fmtNum(d.total)} trades match` : undefined}
          right={
            d && d.total > d.pageSize ? (
              <div className="flex items-center gap-1.5 text-xs text-muted">
                <Button size="icon" variant="ghost" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  <ChevronLeft />
                </Button>
                <span className="num">
                  {page} / {Math.ceil(d.total / d.pageSize)}
                </span>
                <Button size="icon" variant="ghost" aria-label="Next page" disabled={page >= Math.ceil(d.total / d.pageSize)} onClick={() => setPage(page + 1)}>
                  <ChevronRight />
                </Button>
              </div>
            ) : null
          }
        />
        <Table className={cn(q.isFetching && "opacity-70")}>
          <thead>
            <tr>
              <th>Time</th>
              <th>Side</th>
              <th>Token</th>
              <th className="!text-right">Amount</th>
              <th>Paid / received</th>
              <th className="!text-right">USD</th>
              <th className="!text-right">Price</th>
              <th className="!text-right">Realized</th>
              <th className="!text-right">Held</th>
              <th>Tx</th>
            </tr>
          </thead>
          <tbody>
            {(d?.trades ?? []).map((x) => (
              <tr key={x.id}>
                <td className="num whitespace-nowrap text-muted">{fmtDate(x.timestamp, true)}</td>
                <td>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-2">
                    <span className="size-1.5 rounded-full" style={{ background: x.side === "buy" ? "#338ced" : "#e76624" }} />
                    {x.side === "buy" ? "Buy" : "Sell"}
                  </span>
                </td>
                <td className="font-medium text-fg">{x.token.symbol}</td>
                <td className="num text-right">{fmtAmount(x.amount)}</td>
                <td className="num text-muted">
                  {fmtAmount(x.counterAmount)} {x.counterAsset.symbol}
                </td>
                <td className="num text-right">
                  {x.usdValue === null ? (
                    <Tip content="Could not be priced: no stable or native leg and no market price for this hour.">
                      <span className="cursor-help text-faint">unpriced</span>
                    </Tip>
                  ) : (
                    fmtUsd(x.usdValue)
                  )}
                </td>
                <td className="num text-right text-muted">
                  {x.priceUsd === null ? "—" : `$${fmtAmount(x.priceUsd)}`}
                  {x.priceBasis ? <span className="ml-1 text-[10px] text-faint">{x.priceBasis === "stable-leg" ? "S" : x.priceBasis === "native-leg" ? "N" : x.priceBasis === "market-price" ? "M" : "C"}</span> : null}
                </td>
                <td className={cn("num text-right", pnlClass(x.realizedPnlUsd))}>
                  {x.side === "sell" ? fmtUsd(x.realizedPnlUsd, { sign: true }) : ""}
                  {x.unmatchedAmount > 0 ? (
                    <Tip content={`${fmtAmount(x.unmatchedAmount)} sold without a matching buy in the fetched history.`}>
                      <Badge tone="warn" className="ml-1 cursor-help">
                        partial
                      </Badge>
                    </Tip>
                  ) : null}
                </td>
                <td className="num text-right text-muted">{x.side === "sell" ? fmtDuration(x.holdingSeconds) : ""}</td>
                <td>
                  <TxLink hash={x.hash} network={p.network} className="text-[11px]" />
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
        {d && !d.trades.length ? <p className="px-4 py-8 text-center text-xs text-muted">No trades match these filters.</p> : null}
        <p className="border-t border-line px-4 py-2 text-[10.5px] text-faint">Price basis: S = stablecoin leg, N = native leg × native price, M = market price, C = counter-leg market price.</p>
      </Panel>
    </div>
  );
}
