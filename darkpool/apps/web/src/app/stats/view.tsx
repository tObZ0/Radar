"use client";
import { BarChart3 } from "lucide-react";
import { useDeployment, useStats, useTrades, useVaultTvl } from "@/lib/hooks";
import { fmtAmount, fmtPriceX18, ago } from "@/lib/format";
import { Empty, Panel, PanelHeader, Stat, Table } from "@/components/ui";
import { ServiceDown } from "@/components/gates";
import { TxLink } from "@/components/trade/tx";

const big = (s?: string) => BigInt((s ?? "0").split(".")[0] || "0");

export function StatsView() {
  const stats = useStats();
  const trades = useTrades();
  const tvl = useVaultTvl();
  const { dep } = useDeployment();
  const v = (i: number) => (tvl.data?.[i]?.status === "success" ? (tvl.data[i]!.result as bigint) : undefined);
  if (stats.isError) return <Panel><ServiceDown what="Indexer API" /></Panel>;
  const t = stats.data?.totals;
  const daily = [...(stats.data?.daily ?? [])].reverse();
  const maxVol = daily.reduce((m, d) => (big(d.quote_volume) > m ? big(d.quote_volume) : m), 0n);
  return (
    <div className="space-y-6">
      <Panel>
        <div className="grid grid-cols-2 gap-6 p-5 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Settled batches" value={t ? t.batches : "—"} />
          <Stat label="Order fills" value={t ? t.fills : "—"} />
          <Stat label="Volume (WHYPE)" value={t ? fmtAmount(big(t.base_volume), 18, 2) : "—"} />
          <Stat label="Volume (USDC)" value={t ? fmtAmount(big(t.quote_volume), 6, 0) : "—"} />
          <Stat label="OTC settlements" value={t ? t.otcSettlements : "—"} />
          <Stat label="Vault TVL" value={dep ? `${fmtAmount(v(0), 18, 1)} / ${fmtAmount(v(1), 6, 0)}` : "—"} hint="WHYPE / USDC, on-chain" />
        </div>
        <div className="border-t border-line px-5 py-2 text-[11px] text-faint">Source: {stats.data?.source ?? "—"} · indexed through block {stats.data?.indexedThroughBlock ?? "—"}</div>
      </Panel>
      <Panel>
        <PanelHeader title="Daily settled volume" subtitle="USDC notional per UTC day" />
        {daily.length === 0 ? (
          <Empty icon={<BarChart3 className="size-4" />} title="No settled volume yet">Bars appear once batches settle on this network.</Empty>
        ) : (
          <div className="flex h-48 items-end gap-1.5 px-5 pb-5 pt-6">
            {daily.map((d) => {
              const h = maxVol > 0n ? Number((big(d.quote_volume) * 1000n) / maxVol) / 10 : 0;
              return (
                <div key={d.day} className="group relative flex h-full max-w-14 flex-1 items-end" title={`${new Date(d.day).toISOString().slice(0, 10)} · ${fmtAmount(big(d.quote_volume), 6, 0)} USDC · ${d.batches} batches`}>
                  <div className="w-full rounded-t bg-accent/70 transition-colors group-hover:bg-accent" style={{ height: `${Math.max(2, h)}%`, minHeight: 2 }} />
                </div>
              );
            })}
          </div>
        )}
      </Panel>
      <Panel>
        <PanelHeader title="Recent batches" subtitle="Public BatchSettled events" />
        {!trades.data?.trades?.length ? (
          <Empty title="No batches settled yet" />
        ) : (
          <Table head={["Batch", "Clearing price", "Base volume", "Fills", "When", "Tx"]}>
            {trades.data.trades.slice(0, 25).map((r) => (
              <tr key={r.tx_hash + r.batch_id}>
                <td className="num px-4 py-2.5">#{r.batch_id}</td>
                <td className="num px-4 py-2.5">{fmtPriceX18(r.price_x18)}</td>
                <td className="num px-4 py-2.5">{fmtAmount(big(r.base_volume), 18, 4)}</td>
                <td className="num px-4 py-2.5">{r.fills}</td>
                <td className="px-4 py-2.5 text-xs text-muted">{ago(Number(r.ts) * 1000)}</td>
                <td className="px-4 py-2.5"><TxLink hash={r.tx_hash} /></td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </div>
  );
}
