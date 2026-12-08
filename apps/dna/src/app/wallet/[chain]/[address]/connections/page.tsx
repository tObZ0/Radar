"use client";
import { useState } from "react";
import type { GraphEdge, RelationshipGraph } from "@radar/dna";
import { useApi } from "@/lib/client/api";
import { useWallet } from "@/components/dna/wallet-context";
import { AddressLink, DemoBanner, EvidenceList, TxLink } from "@/components/dna/bits";
import { RelationGraph } from "@/components/dna/graph";
import { LockedPanel } from "@/components/dna/sections";
import { Legend } from "@/components/charts/charts";
import { Badge, ErrorNote, Panel, PanelHeader, Skeleton, Table } from "@/components/ui/primitives";
import { cn, fmtDate, fmtUsd } from "@/lib/utils";

export default function ConnectionsPage() {
  const { profile: p, network, address } = useWallet();
  const [showInferred, setShowInferred] = useState(true);
  const [sel, setSel] = useState<GraphEdge | null>(null);
  const q = useApi<{ graph: RelationshipGraph }>(["graph", network, address], p.gated.relationshipGraph ? null : `/api/profiles/${network}/${address}/graph`);
  if (p.gated.relationshipGraph)
    return (
      <LockedPanel title="The relationship graph">
        Funding source: {p.relationships.funder ? <AddressLink network={network} address={p.relationships.funder.address} /> : "not found in fetched history"}. Every Pro feature is unlocked on the Demo network so you can evaluate it.
      </LockedPanel>
    );
  const g = q.data?.graph;
  const other = (e: GraphEdge) => (e.source === p.wallet ? e.target : e.source);
  const edges = [...(g?.edges ?? [])].filter((e) => showInferred || e.basis === "observed").sort((a, b) => (a.basis === b.basis ? b.strength - a.strength : a.basis === "observed" ? -1 : 1));
  return (
    <div className="space-y-4">
      {p.dataMode === "demo" ? <DemoBanner /> : null}
      <ErrorNote error={q.error} />
      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <Panel>
          <PanelHeader
            title="Relationship graph"
            subtitle="Solid lines are observed in this wallet's own transactions. Dashed violet lines are inferred from patterns and are not proof of common ownership."
            right={
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-fg-2">
                <input type="checkbox" checked={showInferred} onChange={(e) => setShowInferred(e.target.checked)} className="accent-[#9b84ff]" />
                Show inferred
              </label>
            }
          />
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2">
            <Legend
              items={[
                { label: "Observed link", color: "#8a8f9d" },
                { label: "Inferred link", color: "#9b84ff", dashed: true },
                { label: "Subject", color: "#4c8dff" },
                { label: "Funding source", color: "#9b84ff" },
                { label: "Counterparty", color: "#2a2f3b" },
              ]}
            />
            <span className="text-[11px] text-faint">Node size = transfers with subject · click a node to open it · click a line for evidence</span>
          </div>
          {q.isLoading ? <Skeleton className="m-4 h-[480px]" /> : g && g.nodes.length > 1 ? <RelationGraph graph={g} network={network} showInferred={showInferred} selected={sel} onSelectEdge={setSel} /> : <p className="px-4 py-24 text-center text-xs text-muted">No counterparties were found in the fetched history.</p>}
        </Panel>
        <div className="space-y-4">
          <Panel>
            <PanelHeader title={sel ? "Link evidence" : "Funding source"} subtitle={sel ? <AddressLink network={network} address={other(sel)} chars={10} /> : "Earliest inbound native transfer in the fetched history"} />
            <div className="p-4">
              {sel ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge tone={sel.basis === "observed" ? "neutral" : "violet"}>{sel.basis}</Badge>
                    <span className="text-muted">strength {Math.round(sel.strength * 100)}%</span>
                    <span className="text-muted">
                      in {sel.inCount} · out {sel.outCount}
                    </span>
                    <span className="text-muted">
                      {fmtUsd(sel.inUsd)} in · {fmtUsd(sel.outUsd)} out
                    </span>
                  </div>
                  {sel.signals.map((s, i) => (
                    <div key={i} className="rounded-md border border-line p-2.5">
                      <div className="flex items-center gap-2 text-xs">
                        <Badge tone={s.basis === "observed" ? "neutral" : "violet"}>{s.type.replace(/-/g, " ")}</Badge>
                        <span className="text-muted">{Math.round(s.strength * 100)}%</span>
                      </div>
                      <p className="mt-1.5 text-xs text-fg-2">{s.description}</p>
                      <EvidenceList evidence={s.evidence} network={p.network} max={4} className="mt-2" />
                    </div>
                  ))}
                </div>
              ) : g?.funder ? (
                <div className="space-y-1.5 text-xs">
                  <AddressLink network={network} address={g.funder.address} chars={10} className="text-[13px]" />
                  <div className="text-muted">
                    {fmtDate(g.funder.timestamp, true)} · <TxLink hash={g.funder.hash} network={p.network} />
                  </div>
                  {!p.quality.coverage.complete ? <p className="text-warn">History is partial: an earlier funder may exist.</p> : null}
                </div>
              ) : (
                <p className="text-xs text-muted">No inbound native transfer found in the fetched history.</p>
              )}
            </div>
          </Panel>
          {g?.notes.length ? (
            <Panel className="px-4 py-3">
              <div className="label-caps mb-1">Method notes</div>
              <ul className="list-disc space-y-1 pl-4 text-[11.5px] text-muted">
                {g.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>
      <Panel>
        <PanelHeader title="Connections" subtitle={`${edges.length} links`} />
        <div className="max-h-[440px] overflow-y-auto">
          <Table>
            <thead className="sticky top-0 bg-panel">
              <tr>
                <th>Wallet</th>
                <th>Basis</th>
                <th>Signals</th>
                <th className="!text-right">Strength</th>
                <th className="!text-right">In / out</th>
                <th className="!text-right">Volume</th>
              </tr>
            </thead>
            <tbody>
              {edges.map((e) => (
                <tr key={`${e.source}-${e.target}`} className={cn("cursor-pointer", sel === e && "bg-hover")} onClick={() => setSel(e)}>
                  <td>
                    <AddressLink network={network} address={other(e)} />
                  </td>
                  <td>
                    <Badge tone={e.basis === "observed" ? "neutral" : "violet"}>{e.basis}</Badge>
                  </td>
                  <td className="text-xs text-muted">{e.signals.map((s) => s.type.replace(/-/g, " ")).join(", ")}</td>
                  <td className="num text-right">{Math.round(e.strength * 100)}%</td>
                  <td className="num text-right text-muted">
                    {e.inCount} / {e.outCount}
                  </td>
                  <td className="num text-right">{fmtUsd((e.inUsd ?? 0) + (e.outUsd ?? 0) || null)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      </Panel>
    </div>
  );
}
