"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Check, Minus, Plus, X } from "lucide-react";
import type { ActivityPoint, AssetRef } from "@radar/dna";
import { useApi } from "@/lib/client/api";
import type { NetworkInfo } from "@/lib/client/types";
import { guardInput } from "@/lib/client/input";
import { PageHeader } from "@/components/shell/page-header";
import { NetworkTag, walletHref } from "@/components/dna/bits";
import { fmtMetric } from "@/components/dna/sections";
import { LockedPanel } from "@/components/dna/sections";
import { GroupedBars, MultiLine, SERIES } from "@/components/charts/charts";
import type { WalletRow } from "@/components/dna/wallet-table";
import { Badge, Button, Empty, ErrorNote, Input, Panel, PanelHeader, Select, Skeleton, Table } from "@/components/ui/primitives";
import { cn, short } from "@/lib/utils";

interface Cmp {
  wallets: { wallet: string; network: string; dataMode: "live" | "demo"; generatedAt: number }[];
  rows: { key: string; label: string; unit: string; values: (number | null)[]; best: number | null; better: string | null }[];
  labels: { label: string; has: boolean[] }[];
  sharedTokens: AssetRef[];
  monthly: ActivityPoint[][];
  holding: { bucket: string; count: number }[][];
  behavior: { key: string; title: string; verdict: string; confidence: string }[][];
}

function CompareInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const refs = (sp.get("w") ?? "").split(",").filter(Boolean);
  const setRefs = (r: string[]) => router.replace(r.length ? `/compare?w=${r.join(",")}` : "/compare");
  const q = useApi<Cmp>(["compare", refs.join(",")], refs.length >= 2 ? `/api/compare?w=${refs.join(",")}` : null);
  const { data: networks } = useApi<NetworkInfo[]>(["networks"], "/api/networks", { staleTime: 300_000 });
  const { data: analysed } = useApi<{ rows: WalletRow[] }>(["profiles", "picker"], "/api/profiles?sort=updated");
  const [addr, setAddr] = useState("");
  const [net, setNet] = useState("demo");
  const [err, setErr] = useState<string | null>(null);
  const d = q.data;

  const add = (ref: string) => {
    if (refs.includes(ref)) return;
    if (refs.length >= 4) return setErr("Compare up to four wallets.");
    setErr(null);
    setRefs([...refs, ref]);
  };
  const monthly = useMemo(() => {
    if (!d) return [];
    const periods = [...new Set(d.monthly.flat().map((m) => m.period))].sort();
    return periods.map((p) => Object.fromEntries([["period", p], ...d.monthly.map((ms, i) => [`w${i}`, ms.find((m) => m.period === p)?.swaps ?? (ms[0] && p >= ms[0].period && p <= ms[ms.length - 1]!.period ? 0 : null)])]));
  }, [d]);
  const holding = useMemo(() => (d ? d.holding[0]!.map((b, bi) => Object.fromEntries([["bucket", b.bucket], ...d.holding.map((h, i) => [`w${i}`, h[bi]?.count ?? 0])])) : []), [d]);
  const series = (d?.wallets ?? []).map((w, i) => ({ key: `w${i}`, label: short(w.wallet, 4) }));

  return (
    <div className="space-y-4">
      <PageHeader title="Wallet Comparison" subtitle="Side-by-side metrics, scores, labels and behaviour for two to four analysed wallets. Best values are marked only where higher or lower is clearly better." />
      <Panel className="p-3">
        <div className="flex flex-wrap items-center gap-2">
          {refs.map((r, i) => {
            const [n, a] = r.split(":");
            return (
              <span key={r} className="inline-flex items-center gap-2 rounded-md border border-line bg-panel-2 py-1 pl-2 pr-1 text-xs">
                <span className="size-2 rounded-[2px]" style={{ background: SERIES[i] }} />
                <span className="mono text-fg-2">{short(a ?? "", 4)}</span>
                <NetworkTag slug={n ?? ""} />
                <button aria-label="Remove" onClick={() => setRefs(refs.filter((x) => x !== r))} className="rounded p-0.5 text-faint hover:bg-hover hover:text-fg">
                  <X className="size-3" />
                </button>
              </span>
            );
          })}
          {refs.length < 4 ? (
            <form
              className="flex items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                const g = guardInput(addr);
                if (!g.ok || !/^0x[0-9a-fA-F]{40}$/.test(addr.trim())) return setErr(g.ok ? "Enter a 0x address (resolve ENS names from search first)." : g.message);
                add(`${net}:${addr.trim().toLowerCase()}`);
                setAddr("");
              }}
            >
              <Input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="0x… address" className="mono w-[220px]" aria-label="Address to add" />
              <Select value={net} onChange={(e) => setNet(e.target.value)} aria-label="Network">
                {(networks ?? []).map((n) => (
                  <option key={n.slug} value={n.slug}>
                    {n.name}
                  </option>
                ))}
              </Select>
              <Button type="submit" size="md">
                <Plus /> Add
              </Button>
            </form>
          ) : null}
          {analysed?.rows.length && refs.length < 4 ? (
            <Select value="" onChange={(e) => e.target.value && add(e.target.value)} aria-label="Add an analysed wallet" className="ml-auto">
              <option value="">Add analysed wallet…</option>
              {analysed.rows
                .filter((r) => !refs.includes(`${r.network}:${r.address}`))
                .map((r) => (
                  <option key={r.network + r.address} value={`${r.network}:${r.address}`}>
                    {short(r.address, 6)} · {r.network}
                    {r.dataMode === "DEMO" ? " (demo)" : ""}
                  </option>
                ))}
            </Select>
          ) : null}
        </div>
        {err ? <p className="mt-2 text-xs text-down">{err}</p> : null}
      </Panel>

      {refs.length < 2 ? (
        <Panel>
          <Empty title="Add at least two wallets">Pick analysed wallets from the menu above, or add an address. Wallets must be analysed before they can be compared.</Empty>
        </Panel>
      ) : q.isLoading ? (
        <Skeleton className="h-80" />
      ) : q.error?.code === "PLAN_REQUIRED" ? (
        <LockedPanel title="Comparison of live wallets" />
      ) : q.error ? (
        <div className="space-y-2">
          <ErrorNote error={q.error} />
          {q.error.code === "NO_PROFILE"
            ? ((q.error.details as { missing?: string[] })?.missing ?? []).map((m) => {
                const [n, a] = m.split(":");
                return (
                  <Link key={m} href={walletHref(n!, a!)} className="block text-xs text-accent">
                    Analyse {short(a!, 6)} on {n} →
                  </Link>
                );
              })
            : null}
        </div>
      ) : d ? (
        <>
          {d.wallets.some((w) => w.dataMode === "demo") ? (
            <p className="text-[11.5px] text-demo">{d.wallets.every((w) => w.dataMode === "demo") ? "All compared wallets use synthetic demo data." : "Some compared wallets use synthetic demo data; do not draw conclusions across demo and live wallets."}</p>
          ) : null}
          <Panel>
            <Table>
              <thead>
                <tr>
                  <th>Metric</th>
                  {d.wallets.map((w, i) => (
                    <th key={w.wallet} className="!text-right">
                      <Link href={walletHref(w.network, w.wallet)} className="inline-flex items-center gap-1.5 normal-case tracking-normal hover:text-fg">
                        <span className="size-2 rounded-[2px]" style={{ background: SERIES[i] }} />
                        <span className="mono text-[11.5px] text-fg-2">{short(w.wallet, 4)}</span>
                        {w.dataMode === "demo" ? <Badge tone="demo">demo</Badge> : null}
                      </Link>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.key}>
                    <td className="text-fg-2">
                      {r.label}
                      {r.better ? <span className="ml-1.5 text-[10px] text-faint">{r.better === "higher" ? "↑ better" : "↓ better"}</span> : null}
                    </td>
                    {r.values.map((v, i) => (
                      <td key={i} className={cn("num text-right", r.best === i ? "font-medium text-fg" : "text-fg-2")}>
                        {r.best === i ? <span className="mr-1.5 inline-block size-1.5 rounded-full bg-up align-middle" title="Best" /> : null}
                        {fmtMetric({ value: v, unit: r.unit as never })}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </Table>
          </Panel>
          <div className="grid gap-4 xl:grid-cols-2">
            <Panel>
              <PanelHeader title="Classifications" />
              <Table>
                <thead>
                  <tr>
                    <th />
                    {d.wallets.map((w, i) => (
                      <th key={w.wallet} className="w-20 !text-center">
                        <span className="inline-block size-2 rounded-[2px]" style={{ background: SERIES[i] }} title={w.wallet} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.labels.map((l) => (
                    <tr key={l.label}>
                      <td className="text-fg-2">{l.label}</td>
                      {l.has.map((h, i) => (
                        <td key={i} className="w-20 text-center">
                          {h ? <Check className="mx-auto size-3.5 text-up" aria-label="yes" /> : <Minus className="mx-auto size-3 text-faint" aria-label="no" />}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </Table>
              {!d.labels.length ? <p className="px-4 py-6 text-xs text-muted">None of the wallets met a label&apos;s criteria.</p> : null}
            </Panel>
            <Panel>
              <PanelHeader title="Behaviour verdicts" />
              <Table>
                <thead>
                  <tr>
                    <th />
                    {d.wallets.map((w, i) => (
                      <th key={w.wallet}>
                        <span className="inline-block size-2 rounded-[2px]" style={{ background: SERIES[i] }} title={w.wallet} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(d.behavior[0] ?? []).map((b) => (
                    <tr key={b.key}>
                      <td className="text-muted">{b.title}</td>
                      {d.behavior.map((bs, i) => (
                        <td key={i} className="text-[12px] text-fg-2">
                          {bs.find((x) => x.key === b.key)?.verdict ?? "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Panel>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Panel>
              <PanelHeader title="Swaps per month" />
              <div className="p-4">
                <MultiLine data={monthly} series={series} />
              </div>
            </Panel>
            <Panel>
              <PanelHeader title="Holding period distribution" subtitle="Closed lots per bucket" />
              <div className="p-4">
                <GroupedBars data={holding} x="bucket" series={series} />
              </div>
            </Panel>
          </div>
          <Panel>
            <PanelHeader title="Tokens traded by every wallet" />
            <div className="flex flex-wrap gap-1.5 p-4">
              {d.sharedTokens.length ? d.sharedTokens.map((t) => <Badge key={t.address}>{t.symbol}</Badge>) : <p className="text-xs text-muted">No token was traded by all compared wallets.</p>}
            </div>
          </Panel>
        </>
      ) : null}
    </div>
  );
}

export default function ComparePage() {
  return (
    <Suspense fallback={<Skeleton className="h-60" />}>
      <CompareInner />
    </Suspense>
  );
}
