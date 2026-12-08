"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { api, useApi } from "@/lib/client/api";
import { PageHeader } from "@/components/shell/page-header";
import { AddressLink, NetworkTag } from "@/components/dna/bits";
import { ChannelsPanel } from "@/components/dna/channels-panel";
import { Badge, Button, Empty, Panel, Segmented, Select, Skeleton } from "@/components/ui/primitives";
import { cn, fmtDate, short, timeAgo } from "@/lib/utils";

interface Alert {
  id: string;
  kind: string;
  title: string;
  body: string;
  severity: "info" | "notable" | "high";
  txHash: string | null;
  occurredAt: string | null;
  createdAt: string;
  readAt: string | null;
  network: string;
  address: string;
  watchLabel: string | null;
}
const KINDS: Record<string, string> = { NEW_TOKEN: "New token", LARGE_TX: "Large transaction", DISPOSAL: "Disposal", NEW_COUNTERPARTY: "New interaction", BEHAVIOR_CHANGE: "Behaviour change", ACCUMULATION: "Accumulation" };

export default function AlertsPage() {
  const qc = useQueryClient();
  const [kind, setKind] = useState("");
  const [unread, setUnread] = useState<"0" | "1">("0");
  const qs = new URLSearchParams({ unread });
  if (kind) qs.set("kind", kind);
  const q = useApi<{ unread: number; items: Alert[] }>(["alerts", qs.toString()], `/api/alerts?${qs}`, { refetchInterval: 30_000 });
  const mark = async (body: object) => {
    await api("/api/alerts", { method: "POST", json: body });
    void q.refetch();
    void qc.invalidateQueries({ queryKey: ["workspace"] });
  };
  return (
    <div className="space-y-4">
      <PageHeader
        title="Alerts"
        subtitle="Generated when a watched wallet's new profile differs from its previous snapshot: new token purchases, large transactions, disposals, new counterparties, behaviour changes and accumulation."
        right={
          <Button size="sm" variant="secondary" disabled={!q.data?.unread} onClick={() => mark({ all: true })}>
            <CheckCheck /> Mark all read
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Segmented value={unread} onChange={setUnread} options={[{ value: "0", label: "All" }, { value: "1", label: `Unread${q.data ? ` (${q.data.unread})` : ""}` }]} />
        <Select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Alert type">
          <option value="">All types</option>
          {Object.entries(KINDS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
      </div>
      <Panel>
        {q.isLoading ? (
          <Skeleton className="m-4 h-40" />
        ) : !q.data?.items.length ? (
          <Empty icon={<Bell />} title="No alerts">
            Alerts appear after a watched wallet is checked at least twice and something changed.
          </Empty>
        ) : (
          <ul className="divide-y divide-line">
            {q.data.items.map((a) => (
              <li key={a.id} className={cn("flex items-start gap-3 px-4 py-3", !a.readAt && "bg-accent/[0.03]")}>
                <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", a.severity === "high" ? "bg-down" : a.severity === "notable" ? "bg-warn" : "bg-accent")} title={a.severity} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cn("text-[13px]", a.readAt ? "text-fg-2" : "font-medium text-fg")}>{a.title}</span>
                    <Badge>{KINDS[a.kind] ?? a.kind}</Badge>
                    {a.network === "demo" ? <Badge tone="demo">demo</Badge> : null}
                  </div>
                  <p className="mt-0.5 text-xs text-muted">{a.body}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-faint">
                    <AddressLink network={a.network} address={a.address} label={a.watchLabel} className="text-[11px]" />
                    <NetworkTag slug={a.network} />
                    {a.occurredAt ? <span>activity {fmtDate(a.occurredAt, true)}</span> : null}
                    {a.txHash ? <span className="mono">{short(a.txHash, 6)}</span> : null}
                    <span>· detected {timeAgo(a.createdAt)}</span>
                  </div>
                </div>
                {!a.readAt ? (
                  <Button size="sm" variant="ghost" onClick={() => mark({ ids: [a.id] })}>
                    Mark read
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <ChannelsPanel />
    </div>
  );
}
