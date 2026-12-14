"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client";
import { dateTime, int, pct } from "@/lib/format";
import type { TxDetail } from "@/lib/types";
import { Amount, KindBadge, RuneLink, WalletLink } from "../entities";
import { NotesPanel, WatchButton } from "../research";
import { Card, CopyButton, ErrorState, Skeleton, Stat, Table, Td, Th } from "../ui";

export function TxView({ txid }: { txid: string }) {
  const q = useQuery({ queryKey: ["tx", txid], queryFn: () => api<TxDetail>(`/api/tx/${txid}`) });
  if (q.isError) return <Card><ErrorState error={q.error} retry={() => q.refetch()} /></Card>;
  if (!q.data) return <Skeleton className="h-64" />;
  const t = q.data;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] font-medium uppercase tracking-wider text-faint">Transaction</div>
          <div className="mt-1 flex items-center gap-2"><h1 className="break-all font-mono text-sm">{t.txid}</h1><CopyButton text={t.txid} /></div>
          <a className="mt-1 inline-block text-xs text-muted hover:text-accent" href={`https://mempool.space/tx/${t.txid}`} target="_blank" rel="noreferrer noopener">View raw transaction on mempool.space ↗</a>
        </div>
        <WatchButton kind="TX" refId={t.txid} />
      </div>
      <div className="card grid grid-cols-2 gap-6 p-5 sm:grid-cols-4">
        <Stat label="Block" value={int(t.height)} />
        <Stat label="Time" value={dateTime(t.time)} />
        <Stat label="Confirmations" value={int(t.confirmations)} />
        <Stat label="Runes affected" value={t.runes.length} />
      </div>
      {t.runes.map((r) => (
        <Card key={r.runeId} title={<div className="flex items-center gap-2"><RuneLink id={r.runeId} name={r.spacedName} symbol={r.symbol} /><KindBadge kind={r.kind} /></div>} sub={`Runestone: ${r.artifact}`}>
          <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-5">
            <Stat label="Moved" value={<Amount raw={r.moved} divisibility={r.divisibility} />} sub={r.shareOfSupply ? pct(r.shareOfSupply) + " of supply" : undefined} />
            <Stat label="Minted" value={<Amount raw={r.minted} divisibility={r.divisibility} />} />
            <Stat label="Premine" value={<Amount raw={r.premine} divisibility={r.divisibility} />} />
            <Stat label="Burned" value={<Amount raw={r.burned} divisibility={r.divisibility} />} />
            <Stat label="Senders / receivers" value={`${r.senders} / ${r.receivers}`} />
          </div>
          <Table>
            <thead><tr><Th>Wallet</Th><Th right>Balance change</Th></tr></thead>
            <tbody>{r.deltas.map((d) => <tr key={d.owner}><Td><WalletLink owner={d.owner} /></Td><Td right><Amount raw={d.delta} divisibility={r.divisibility} symbol={r.symbol} signed /></Td></tr>)}</tbody>
          </Table>
        </Card>
      ))}
      <NotesPanel subject={`tx:${t.txid}`} />
    </div>
  );
}
