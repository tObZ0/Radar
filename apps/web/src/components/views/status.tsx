"use client";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, XCircle } from "lucide-react";
import { api } from "@/lib/client";
import { ago, dateTime, int, usd } from "@/lib/format";
import type { Status } from "@/lib/types";
import { Badge, Card, ErrorState, PageHeader, Rows, Stat, Table, Td, Th, Unavailable } from "../ui";

export function StatusView() {
  const q = useQuery({ queryKey: ["status"], queryFn: () => api<Status>("/api/status"), refetchInterval: 15_000 });
  const s = q.data;
  return (
    <div className="space-y-4">
      <PageHeader title="Data status" sub="Coverage and freshness of everything on this platform. If a source is down, pages show it as unavailable rather than substituting data." />
      {q.isError ? <Card><ErrorState error={q.error} retry={() => q.refetch()} /></Card> : !s ? <Rows n={6} /> : (
        <>
          <div className="card grid grid-cols-2 gap-6 p-5 md:grid-cols-4">
            <Stat label="Indexed height" value={s.index ? int(s.index.height) : "—"} sub={s.index?.time ? `block time ${ago(s.index.time)}` : undefined} />
            <Stat label="Chain tip" value={s.chainTip !== null ? int(s.chainTip) : "—"} sub={s.lagBlocks !== null ? (s.lagBlocks === 0 ? "in sync" : `${s.lagBlocks} blocks behind`) : "reported by the worker"} />
            <Stat label="Coverage" value={s.index ? (s.index.mode === "full" ? "Full history" : "Recent window") : "—"} sub={s.index ? `blocks ${int(s.index.startHeight)}–${int(s.index.height)} · ${int(s.index.blocks)} stored` : undefined} />
            <Stat label="Runes seen" value={s.index ? int(s.index.runeCount) : "—"} sub={s.index?.source ? `source: ${s.index.source}` : undefined} />
          </div>
          {s.index?.mode === "window" && (
            <div className="card border-l-2 border-warn px-4 py-3 text-xs leading-relaxed text-muted">
              <span className="font-medium text-warn">Window mode.</span> Only blocks from {int(s.index.startHeight)} are indexed. Runes etched earlier are marked &quot;partial history&quot; and their balances only reflect activity inside the window. Set <code className="font-mono">INDEX_MODE=full</code> with a Bitcoin Core node for exact all-time figures.
            </div>
          )}
          {s.index?.lastError && <div className="card px-4 py-3 text-xs text-down">Last indexer error: {s.index.lastError}</div>}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Worker" sub={s.worker ? `Started ${dateTime(s.worker.startedAt)}` : undefined}>
              {!s.worker ? <Unavailable title="No worker heartbeat">The indexing worker has never reported. Start it with <code className="font-mono">pnpm dev:worker</code>.</Unavailable> : (
                <>
                  <div className="mb-3 flex items-center gap-2 text-sm">{s.worker.ok ? <CheckCircle2 className="size-4 text-up" /> : <XCircle className="size-4 text-down" />}{s.worker.ok ? "Running" : "Stale"} · last heartbeat {s.worker.beatAgeSec}s ago</div>
                  <Table>
                    <thead><tr><Th>Job</Th><Th right>Runs</Th><Th right>Last run</Th><Th>Status</Th></tr></thead>
                    <tbody>
                      {Object.entries(s.worker.jobs).map(([k, j]) => (
                        <tr key={k}><Td>{k}</Td><Td right>{int(j.runs)}</Td><Td right className="text-xs text-muted">{ago(j.lastRun)}</Td><Td>{j.lastError ? <Badge tone="down" title={j.lastError}>error</Badge> : <Badge tone="up">ok</Badge>}</Td></tr>
                      ))}
                    </tbody>
                  </Table>
                </>
              )}
            </Card>
            <Card title="Providers" sub="Latest health check per external source">
              {s.providers.length === 0 ? <Unavailable title="No provider checks recorded yet" /> : (
                <Table>
                  <thead><tr><Th>Provider</Th><Th>Status</Th><Th right>Latency</Th><Th right>Checked</Th></tr></thead>
                  <tbody>
                    {s.providers.map((p) => (
                      <tr key={p.provider}><Td>{p.provider}</Td><Td>{p.ok ? <Badge tone="up">ok</Badge> : <Badge tone="down" title={p.detail ?? undefined}>unavailable</Badge>}{!p.ok && p.detail && <div className="mt-1 max-w-xs truncate text-[11px] text-faint" title={p.detail}>{p.detail}</div>}</Td><Td right>{p.latencyMs}ms</Td><Td right className="text-xs text-muted">{ago(p.checkedAt)}</Td></tr>
                    ))}
                  </tbody>
                </Table>
              )}
              <div className="mt-3 grid grid-cols-2 gap-4 text-sm">
                <Stat label="BTC/USD" value={s.btcUsd ? usd(s.btcUsd.usd) : "—"} sub={s.btcUsd ? `${s.btcUsd.source} · ${ago(s.btcUsd.at)}` : "unavailable"} />
                <Stat label="AI analyst" value={s.ai.configured ? "Configured" : "Not configured"} />
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
