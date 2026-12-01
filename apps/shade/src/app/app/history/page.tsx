"use client";

import { Download, History } from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/shell/page-header";
import { IdentityGate } from "@/components/identity/identity-gate";
import { Panel } from "@/components/ui/panel";
import { Segmented } from "@/components/ui/segmented";
import { Button } from "@/components/ui/button";
import { EmptyState, Skeleton } from "@/components/ui/states";
import { ActivityRow } from "@/components/activity-row";
import { buildActivity, toCsv, useHistoryEntries, type CsvRow } from "@/hooks/use-activity";
import { useScanner } from "@/hooks/use-scan";
import type { UnlockedSession } from "@/lib/vault/session";
import { formatUnits } from "viem";

type Filter = "all" | "received" | "sent" | "swept";

function HistoryView({ session }: { session: UnlockedSession }) {
  const history = useHistoryEntries(session);
  const s = useScanner(session);
  const [filter, setFilter] = useState<Filter>("all");
  const items = useMemo(() => buildActivity(history.data ?? [], s.payments, s.network.chain.id), [history.data, s.payments, s.network.chain.id]);
  const shown = filter === "all" ? items : items.filter((i) => i.kind === filter);

  function exportCsv() {
    const rows: CsvRow[] = items.map((i) => {
      const date = i.at ? new Date(i.at).toISOString() : "";
      if (i.kind === "received") {
        const d = i.payment.decoded;
        return { date, type: "received", asset: d.kind === "erc20" ? `${d.token} (base units)` : "HYPE", amount: d.amount === undefined ? "" : d.kind === "native" ? formatUnits(d.amount, 18) : d.amount.toString(), counterparty: i.payment.sender ?? "", stealthAddress: i.payment.stealthAddress, txHash: i.payment.txHash ?? "" };
      }
      const e = i.entry;
      const asset = e.asset.kind === "native" ? e.symbol || "HYPE" : e.asset.token;
      if (e.kind === "sent") return { date, type: `sent (${e.status})`, asset, amount: formatUnits(e.amount, e.decimals), counterparty: e.recipientFingerprint, stealthAddress: e.stealthAddress, txHash: e.hashes[0] ?? "" };
      if (e.kind === "swept") return { date, type: "collected", asset: e.asset.kind === "native" ? asset : `${asset} (base units)`, amount: e.asset.kind === "native" ? formatUnits(e.amount, 18) : e.amount.toString(), counterparty: e.to, stealthAddress: e.stealthAddress, txHash: e.txHash };
      return { date, type: e.kind, asset, amount: "", counterparty: "", stealthAddress: "", txHash: "" };
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv" }));
    a.download = `shade-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-6">
        <Segmented value={filter} onChange={setFilter} options={[{ value: "all", label: "All" }, { value: "received", label: "Received" }, { value: "sent", label: "Sent" }, { value: "swept", label: "Collected" }]} />
        <Button size="sm" variant="outline" disabled={items.length === 0} onClick={exportCsv}>
          <Download className="size-3.5" /> Export CSV
        </Button>
      </div>
      <div className="mt-6 border-t border-line">
        {history.isLoading ? (
          <div className="grid gap-3 p-6">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : shown.length === 0 ? (
          <EmptyState icon={<History className="size-5" />} title="Nothing here yet">
            Payments you send, receive and collect on this device appear here, encrypted at rest.
          </EmptyState>
        ) : (
          shown.map((i) => <ActivityRow key={`${i.kind}:${i.id}`} item={i} />)
        )}
      </div>
    </Panel>
  );
}

export default function HistoryPage() {
  return (
    <>
      <PageHeader eyebrow="Account" title="History" description="A private ledger of everything you sent, received and collected. Decrypted only in this tab; exports are your choice." />
      <IdentityGate title="Unlock to read your history">{(session) => <HistoryView session={session} />}</IdentityGate>
    </>
  );
}
