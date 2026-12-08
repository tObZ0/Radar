"use client";
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, GitCompareArrows, Loader2, RefreshCw } from "lucide-react";
import { api, ApiError, useApi } from "@/lib/client/api";
import type { ProfileResponse } from "@/lib/client/types";
import { Badge, Button, Empty, ErrorNote, Skeleton, Tip } from "@/components/ui/primitives";
import { AnalysisProgress } from "@/components/dna/analysis-progress";
import { CopyButton, DemoBadge, Freshness, NetworkTag, walletHref } from "@/components/dna/bits";
import { WalletContext } from "@/components/dna/wallet-context";
import { cn } from "@/lib/utils";

export default function WalletLayout({ children }: { children: React.ReactNode }) {
  const { chain, address } = useParams<{ chain: string; address: string }>();
  const path = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const key = ["profile", chain, address.toLowerCase()];
  const q = useApi<ProfileResponse>(key, `/api/profiles/${chain}/${address}`);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);

  async function reanalyze(force: boolean) {
    setBusy("analyze");
    setErr(null);
    try {
      await api("/api/analyze", { method: "POST", json: { query: address, network: chain, force } });
      await q.refetch();
      void qc.invalidateQueries({ queryKey: ["workspace"] });
    } catch (e) {
      setErr(e as ApiError);
    } finally {
      setBusy(null);
    }
  }
  async function toggleWatch() {
    setBusy("watch");
    setErr(null);
    try {
      if (q.data?.watchId) await api(`/api/watchlist/${q.data.watchId}`, { method: "DELETE" });
      else await api("/api/watchlist", { method: "POST", json: { network: chain, address } });
      await q.refetch();
      void qc.invalidateQueries({ queryKey: ["watchlist"] });
    } catch (e) {
      setErr(e as ApiError);
    } finally {
      setBusy(null);
    }
  }

  if (q.isLoading) return <Skeleton className="h-40 w-full" />;
  if (q.error) return <ErrorNote error={q.error} />;
  const d = q.data!;
  const job = d.latestJob;
  const running = job && (job.status === "QUEUED" || job.status === "RUNNING");

  if (!d.profile) {
    if (running) return <AnalysisProgress id={job.id} address={address} network={chain} onDone={() => q.refetch()} />;
    return (
      <div className="mx-auto max-w-xl pt-6">
        {job?.status === "FAILED" ? <ErrorNote className="mb-4" error={{ message: job.error ?? "The last analysis failed.", code: job.errorCode ?? undefined }} /> : null}
        <Empty title="This wallet has not been analysed yet" action={<Button variant="primary" onClick={() => reanalyze(false)} disabled={busy !== null}>{busy ? <Loader2 className="animate-spin" /> : null}Analyze wallet</Button>}>
          <span className="mono">{address}</span> on {chain}. Analysis reads the wallet&apos;s public history; nothing is signed and no wallet connection is needed.
        </Empty>
        <ErrorNote error={err} />
      </div>
    );
  }

  const p = d.profile;
  const base = walletHref(chain, p.wallet);
  const tabs = [
    { href: base, label: "DNA Profile" },
    { href: `${base}/trading`, label: "Trading Intelligence" },
    { href: `${base}/connections`, label: "Connections" },
  ];
  return (
    <WalletContext.Provider value={{ network: chain, address: p.wallet, profile: p, data: d, refetch: () => void q.refetch() }}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="mono truncate text-[17px] font-medium text-fg">{p.wallet}</h1>
            <CopyButton text={p.wallet} />
            {p.dataMode === "demo" ? <DemoBadge /> : <Badge tone="up">LIVE DATA</Badge>}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <NetworkTag slug={p.network.slug} name={p.network.name} />
            <Freshness generatedAt={p.generatedAt} complete={p.quality.coverage.complete} />
            <span className="text-[11px] text-faint">Engine v{p.engineVersion} · prices: {p.priceSource}</span>
          </div>
          <OtherNetworks entries={d.otherNetworks ?? []} wallet={p.wallet} />
          {p.classifications.length ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {p.classifications.map((c) => (
                <Tip key={c.key} content={c.rationale}>
                  <span className={cn("cursor-help rounded-[4px] border px-1.5 py-px text-[11px] font-medium", c.key === "smart-money-candidate" ? "border-violet/35 bg-violet-soft text-violet" : "border-line-strong bg-elevated text-fg-2")}>{c.label}</span>
                </Tip>
              ))}
            </div>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {running ? (
            <Badge tone="accent">
              <Loader2 className="size-3 animate-spin" /> Refreshing…
            </Badge>
          ) : (
            <Button size="sm" variant="secondary" onClick={() => reanalyze(true)} disabled={busy !== null}>
              {busy === "analyze" ? <Loader2 className="animate-spin" /> : <RefreshCw />} Re-analyze
            </Button>
          )}
          <Button size="sm" variant={d.watchId ? "outline" : "secondary"} onClick={toggleWatch} disabled={busy !== null}>
            {d.watchId ? <EyeOff /> : <Eye />} {d.watchId ? "Unwatch" : "Watch"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => router.push(`/compare?w=${chain}:${p.wallet}`)}>
            <GitCompareArrows /> Compare
          </Button>
        </div>
      </div>
      <ErrorNote error={err} className="mb-3" />
      {job?.status === "FAILED" ? <ErrorNote className="mb-3" error={{ message: `The latest refresh failed, so this is the previous profile. ${job.error ?? ""}`, code: job.errorCode ?? undefined }} /> : null}
      {running && job ? (
        <div className="mb-3">
          <AnalysisProgressInline id={job.id} onDone={() => q.refetch()} />
        </div>
      ) : null}
      <nav className="mb-4 flex gap-1 border-b border-line" aria-label="Profile sections">
        {tabs.map((t) => (
          <Link key={t.href} href={t.href} className={cn("-mb-px border-b-2 px-3 pb-2 pt-1 text-[13px] transition-colors", path === t.href ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg-2")}>
            {t.label}
          </Link>
        ))}
      </nav>
      {children}
    </WalletContext.Provider>
  );
}

function AnalysisProgressInline({ id, onDone }: { id: string; onDone: () => void }) {
  const { data } = useApi<{ status: string; progress: number; detail: string | null }>(["analysis", id], `/api/analyses/${id}`, {
    refetchInterval: (q) => {
      const s = q.state.data?.status;
      if (s === "COMPLETE" || s === "FAILED") {
        setTimeout(onDone, 200);
        return false;
      }
      return 800;
    },
  });
  return (
    <div className="flex items-center gap-3 rounded-md border border-line bg-panel px-3 py-2 text-xs text-muted">
      <Loader2 className="size-3.5 animate-spin text-accent" />
      <span>Re-analysing: {data?.detail ?? "queued"}</span>
      <div className="h-1 flex-1 overflow-hidden rounded-full bg-line">
        <div className="h-full bg-accent transition-all" style={{ width: `${data?.progress ?? 0}%` }} />
      </div>
    </div>
  );
}

function OtherNetworks({ entries, wallet }: { entries: NonNullable<ProfileResponse["otherNetworks"]>; wallet: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const analysed = entries.filter((e) => e.analysed);
  const open = entries.filter((e) => !e.analysed && e.available);
  if (!analysed.length && !open.length) return null;
  async function analyse(slug: string) {
    setBusy(slug);
    setErr(null);
    try {
      await api("/api/analyze", { method: "POST", json: { query: wallet, network: slug, force: false } });
      router.push(walletHref(slug, wallet));
    } catch (e) {
      setErr(e as ApiError);
      setBusy(null);
    }
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
      {analysed.length ? <span className="text-faint">Same address on</span> : null}
      {analysed.map((e) => (
        <Tip key={e.slug} content={`${e.summary!.totalTxs.toLocaleString("en-US")} transactions, ${e.summary!.swaps.toLocaleString("en-US")} swaps, ${e.summary!.closedPositions} closed positions${e.summary!.winRate !== null ? `, win rate ${Math.round(e.summary!.winRate * 100)}%` : ""}. Profile from ${new Date(e.summary!.generatedAt).toLocaleDateString("en-US")}.`}>
          <Link href={walletHref(e.slug, wallet)} className="rounded-[4px] border border-line-strong bg-elevated px-1.5 py-px text-fg-2 hover:text-fg">
            {e.name} · {e.summary!.totalTxs.toLocaleString("en-US")} tx
          </Link>
        </Tip>
      ))}
      {open.length ? <span className="text-faint">{analysed.length ? "· analyse on" : "Analyse this address on"}</span> : null}
      {open.map((e) => (
        <button key={e.slug} type="button" onClick={() => analyse(e.slug)} disabled={busy !== null} className="rounded-[4px] border border-dashed border-line-strong px-1.5 py-px text-muted hover:text-fg disabled:opacity-50">
          {busy === e.slug ? <Loader2 className="inline size-3 animate-spin" /> : null} {e.name}
        </button>
      ))}
      {err ? <ErrorNote error={err} className="w-full" /> : null}
    </div>
  );
}
