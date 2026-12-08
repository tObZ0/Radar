"use client";
import Link from "next/link";
import { useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { useApi } from "@/lib/client/api";
import type { NetworkInfo } from "@/lib/client/types";
import { LABELS, labelText } from "@/lib/client/labels";
import { PageHeader } from "@/components/shell/page-header";
import { NetworkTag, walletHref } from "@/components/dna/bits";
import { scoreTone } from "@/components/dna/scores";
import { Badge, Empty, ErrorNote, Input, Panel, PanelHeader, Segmented, Select, Skeleton, Table } from "@/components/ui/primitives";
import { cn, fmtDuration, fmtNum, fmtPct, pnlClass } from "@/lib/utils";

interface Row {
  network: string;
  address: string;
  dataMode: "LIVE" | "DEMO";
  locked: boolean;
  score: number | null;
  confidence: string | null;
  hits: number | null;
  evaluated: number;
  earlyEntries: number | null;
  medianTokenAgeDays: number | null;
  medianChange30d: number | null;
  labels: string[];
  winRate: number | null;
  topEntries: { symbol: string; ageDays: number | null; change30d: number | null; change7d: number | null; early: boolean; hit: boolean }[];
}

export default function ScannerPage() {
  const [network, setNetwork] = useState("all");
  const [minScore, setMinScore] = useState(50);
  const [minEvaluated, setMinEvaluated] = useState(5);
  const [confidence, setConfidence] = useState<"any" | "medium" | "high">("any");
  const [label, setLabel] = useState("");
  const [token, setToken] = useState("");
  const qs = new URLSearchParams({ network, minScore: String(minScore), minEvaluated: String(minEvaluated), confidence });
  if (label) qs.set("label", label);
  if (token.trim()) qs.set("token", token.trim());
  const q = useApi<{ rows: Row[]; tokens: { symbol: string; token: string; network: string; wallets: number; hits: number }[]; universe: number; pro: boolean }>(["scanner", qs.toString()], `/api/scanner?${qs}`, { placeholderData: keepPreviousData });
  const { data: networks } = useApi<NetworkInfo[]>(["networks"], "/api/networks", { staleTime: 300_000 });
  const d = q.data;
  return (
    <div className="space-y-4">
      <PageHeader
        title="Early Entry Scanner"
        subtitle="Ranks profiled wallets by the transparent Early Entry score: how often their first buys came soon after a token began trading and were followed by a large move. A wallet needs repeated hits across several evaluated entries; one lucky trade does not qualify."
      />
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2.5" role="group" aria-label="Scanner filters">
        <Select aria-label="Network" value={network} onChange={(e) => setNetwork(e.target.value)}>
          <option value="all">All networks</option>
          {(networks ?? []).map((n) => (
            <option key={n.slug} value={n.slug}>
              {n.name}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-1.5 text-xs text-muted">
          Min score
          <Input type="number" min={0} max={100} value={minScore} onChange={(e) => setMinScore(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} className="num w-16" />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-muted">
          Min evaluated entries
          <Input type="number" min={1} max={100} value={minEvaluated} onChange={(e) => setMinEvaluated(Math.max(1, Number(e.target.value) || 1))} className="num w-16" />
        </label>
        <Segmented value={confidence} onChange={setConfidence} options={[{ value: "any", label: "Any confidence" }, { value: "medium", label: "≥ Medium" }, { value: "high", label: "High" }]} />
        <Select aria-label="Label" value={label} onChange={(e) => setLabel(e.target.value)}>
          <option value="">Any label</option>
          {LABELS.map((l) => (
            <option key={l.key} value={l.key}>
              {l.label}
            </option>
          ))}
        </Select>
        <Input placeholder="Token symbol or address" value={token} onChange={(e) => setToken(e.target.value)} className="w-[180px]" aria-label="Token" />
      </div>
      <ErrorNote error={q.error} />
      <div className="grid gap-4 xl:grid-cols-[1fr_300px]">
        <Panel>
          <PanelHeader title="Ranked wallets" subtitle={d ? `${d.rows.length} of ${fmtNum(d.universe)} profiled wallets match. The scanner covers wallets analysed on this instance, not the whole chain.` : undefined} />
          {q.isLoading ? (
            <Skeleton className="m-4 h-60" />
          ) : !d?.rows.length ? (
            <Empty title="No wallets match">Lower the minimum score or evaluated entries, or analyse more wallets.</Empty>
          ) : (
            <Table>
              <thead>
                <tr>
                  <th className="w-10">#</th>
                  <th>Wallet</th>
                  <th className="!text-right">Score</th>
                  <th className="!text-right">Hits / evaluated</th>
                  <th className="!text-right">Median token age</th>
                  <th className="!text-right">Median +30d</th>
                  <th>Best early entries</th>
                  <th>Labels</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r, i) => (
                  <tr key={r.network + r.address}>
                    <td className="num text-faint">{i + 1}</td>
                    <td>
                      <Link href={walletHref(r.network, r.address)} className="mono whitespace-nowrap text-fg hover:text-accent">
                        {r.address.slice(0, 10)}…{r.address.slice(-4)}
                      </Link>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <NetworkTag slug={r.network} />
                        {r.dataMode === "DEMO" ? <span className="rounded-[3px] border border-demo/30 px-1 text-[9.5px] font-medium text-demo">DEMO</span> : null}
                      </div>
                    </td>
                    {r.locked ? (
                      <td colSpan={5} className="text-xs text-muted">
                        <span className="inline-flex items-center gap-1.5">
                          <Lock className="size-3" /> Early-entry details for live wallets require Pro ({r.evaluated} entries evaluated).
                        </span>
                      </td>
                    ) : (
                      <>
                        <td className="text-right">
                          <span className={cn("num text-[15px] font-semibold", scoreTone(r.score))}>{r.score}</span>
                          <div className="text-[10px] text-muted">{r.confidence} conf.</div>
                        </td>
                        <td className="num text-right">
                          {r.hits} / {r.evaluated}
                        </td>
                        <td className="num text-right">{r.medianTokenAgeDays === null ? "—" : fmtDuration(r.medianTokenAgeDays * 86400)}</td>
                        <td className={cn("num text-right", pnlClass(r.medianChange30d))}>{fmtPct(r.medianChange30d, 0, true)}</td>
                        <td>
                          <div className="flex flex-wrap gap-1">
                            {r.topEntries.map((e) => (
                              <span key={e.symbol} className="rounded border border-line px-1.5 py-px text-[11px] text-fg-2" title={`Entered ${e.ageDays === null ? "?" : fmtDuration(e.ageDays * 86400)} after first price`}>
                                {e.symbol} <span className={cn("num", pnlClass(e.change30d ?? e.change7d))}>{fmtPct(e.change30d ?? e.change7d, 0, true)}</span>
                              </span>
                            ))}
                          </div>
                        </td>
                      </>
                    )}
                    <td>
                      <div className="flex max-w-[200px] flex-wrap gap-1">
                        {r.labels.slice(0, 2).map((l) => (
                          <Badge key={l} tone={l === "Smart Money Candidate" ? "violet" : "neutral"}>
                            {labelText(l)}
                          </Badge>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Panel>
        <div className="space-y-4">
          <Panel>
            <PanelHeader title="Tokens entered early by several wallets" subtitle="Within 14 days of first recorded price" />
            {d?.tokens.length ? (
              <ul className="divide-y divide-line">
                {d.tokens.map((t) => (
                  <li key={t.network + t.token} className="flex items-center gap-2 px-4 py-2 text-[12.5px]">
                    <button className="font-medium text-fg hover:text-accent" onClick={() => setToken(t.token)}>
                      {t.symbol}
                    </button>
                    <NetworkTag slug={t.network} />
                    <span className="ml-auto text-[11px] text-muted">
                      {t.wallets} wallets · {t.hits} hits
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-6 text-xs text-muted">No token was entered early by two or more profiled wallets.</p>
            )}
          </Panel>
          <Panel className="px-4 py-3 text-[11.5px] leading-relaxed text-muted">
            <div className="label-caps mb-1">How the score works</div>
            Each first buy is compared with the token&apos;s earliest recorded market price. <span className="text-fg-2">Early</span> = within 14 days of it. <span className="text-fg-2">Hit</span> = price rose ≥ 50% within 30 days. The score blends early-entry share, hit rate, early hits and the median 30-day move after entry, then shrinks toward 50 for small samples. See{" "}
            <Link href="/methodology" className="text-accent">
              Methodology
            </Link>
            .
          </Panel>
        </div>
      </div>
    </div>
  );
}
