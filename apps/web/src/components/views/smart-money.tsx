"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, qs } from "@/lib/client";
import type { SmartMoney } from "@/lib/types";
import { NetFlowTable, WhaleTable } from "../flows";
import { TxLink, WalletLink } from "../entities";
import { WatchButton } from "../research";
import { Badge, Button, Card, Empty, ErrorState, Input, PageHeader, Rows, Segmented, Table, Td, Th } from "../ui";

export function SmartMoneyView() {
  const [hours, setHours] = useState<"6" | "24" | "72" | "168">("24");
  const [rune, setRune] = useState("");
  const [applied, setApplied] = useState("");
  const q = useQuery({ queryKey: ["smart-money", hours, applied], queryFn: () => api<SmartMoney>(`/api/smart-money${qs({ hours, rune: applied })}`) });
  const d = q.data;
  return (
    <div className="space-y-4">
      <PageHeader
        title="Smart Money Tracker"
        sub="Early entrants, accumulation, distribution and whale movements, measured from indexed balance changes. Profitability is only shown on wallet pages where market quotes make it measurable."
        actions={
          <>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setApplied(rune.trim()); }}>
              <Input value={rune} onChange={(e) => setRune(e.target.value)} placeholder="Limit to rune (name or id)" className="h-8 w-56 text-xs" aria-label="Rune filter" />
              <Button size="sm">{applied ? "Update" : "Apply"}</Button>
              {applied && <Button size="sm" variant="ghost" type="button" onClick={() => { setRune(""); setApplied(""); }}>Clear</Button>}
            </form>
            <Segmented value={hours} onChange={setHours} options={[{ value: "6", label: "6h" }, { value: "24", label: "24h" }, { value: "72", label: "3d" }, { value: "168", label: "7d" }]} />
          </>
        }
      />
      {q.isError && <Card><ErrorState error={q.error} retry={() => q.refetch()} /></Card>}
      <Card title="Early accumulation" sub={d?.early.criteria}>
        {!d ? <Rows /> : d.early.items.length === 0 ? <Empty title="No wallet meets the early-entry criteria yet">More indexed history is needed: runes must be etched inside the index and reach 25 holders.</Empty> : (
          <Table>
            <thead><tr><Th>Wallet</Th><Th right>Early entries</Th><Th>Runes entered early</Th><Th right>Avg holders now</Th><Th right>Still holding</Th><Th>Evidence</Th><Th /></tr></thead>
            <tbody>
              {d.early.items.map((w) => (
                <tr key={w.owner} className="hover:bg-hover/40">
                  <Td><WalletLink owner={w.owner} /></Td>
                  <Td right>{w.earlyEntries}</Td>
                  <Td><div className="flex max-w-[360px] flex-wrap gap-1">{w.runes.map((r) => <Badge key={r}>{r}</Badge>)}</div></Td>
                  <Td right>{w.avgHoldersOfRunes}</Td>
                  <Td right>{w.stillHolding} / {w.earlyEntries}</Td>
                  <Td><div className="flex flex-col gap-0.5">{w.evidenceTxs.slice(0, 2).map((t) => <TxLink key={t} txid={t} />)}</div></Td>
                  <Td><WatchButton kind="WALLET" refId={w.owner} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <div className="grid gap-4 2xl:grid-cols-2">
        <Card title="Largest net accumulation" sub="Ranked by share of each rune's supply acquired in the window">{!d ? <Rows /> : <NetFlowTable data={d.accumulating} direction="in" />}</Card>
        <Card title="Largest net distribution" sub="Ranked by share of supply sent away in the window">{!d ? <Rows /> : <NetFlowTable data={d.distributing} direction="out" />}</Card>
      </div>
      <Card title="Whale movements" sub={applied ? "Single transfers of ≥0.1% of this rune's supply" : "Single transfers of ≥0.1% of a rune's supply, runes with ≥10 holders"}>{!d ? <Rows /> : <WhaleTable data={d.whales} />}</Card>
    </div>
  );
}
