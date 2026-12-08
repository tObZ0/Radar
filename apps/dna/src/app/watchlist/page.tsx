"use client";
import Link from "next/link";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, Loader2, RefreshCw, Settings2, Trash2 } from "lucide-react";
import { api, ApiError, useApi } from "@/lib/client/api";
import { labelText } from "@/lib/client/labels";
import { PageHeader } from "@/components/shell/page-header";
import { NetworkTag, walletHref } from "@/components/dna/bits";
import { Badge, Button, Empty, ErrorNote, Input, Panel, PanelHeader, Skeleton } from "@/components/ui/primitives";
import { cn, fmtPct, fmtUsd, pnlClass, short, timeAgo } from "@/lib/utils";

interface Thresholds {
  newToken: boolean;
  largeTxUsd: number;
  disposalUsd: number;
  disposalShare: number;
  newCounterparty: boolean;
  behaviorChange: boolean;
  scoreDelta: number;
  accumulationBuys: number;
}
interface Item {
  id: string;
  network: string;
  address: string;
  label: string | null;
  note: string | null;
  enabled: boolean;
  thresholds: Thresholds;
  customAllowed: boolean;
  lastCheckedAt: string | null;
  lastError: string | null;
  unread: number;
  profile: { labels: string[]; realizedPnlUsd: number | null; winRate: number | null; lastActiveAt: string | null; dataMode: string } | null;
}

export default function WatchlistPage() {
  const qc = useQueryClient();
  const q = useApi<{ limit: number; items: Item[]; defaults: Thresholds; customThresholds: boolean }>(["watchlist"], "/api/watchlist");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const run = async (id: string, fn: () => Promise<unknown>) => {
    setBusy(id);
    setErr(null);
    try {
      await fn();
      await q.refetch();
      void qc.invalidateQueries({ queryKey: ["workspace"] });
    } catch (e) {
      setErr(e as ApiError);
    } finally {
      setBusy(null);
    }
  };
  const d = q.data;
  return (
    <div className="space-y-4">
      <PageHeader
        title="Watchlist"
        subtitle="Watched wallets are re-analysed on a schedule by the worker and compared with the previous snapshot. The first check stores a baseline; alerts start from the second."
        right={d ? <span className="text-xs text-muted">{d.items.length} / {d.limit} watched</span> : null}
      />
      <ErrorNote error={err} />
      {q.isLoading ? (
        <Skeleton className="h-40" />
      ) : !d?.items.length ? (
        <Panel>
          <Empty icon={<Eye />} title="No watched wallets">
            Open any wallet profile and press <span className="text-fg-2">Watch</span>.
          </Empty>
        </Panel>
      ) : (
        <div className="space-y-2">
          {d.items.map((w) => (
            <Panel key={w.id}>
              <div className="flex flex-wrap items-center gap-4 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Link href={walletHref(w.network, w.address)} className="mono text-[13px] text-fg hover:text-accent">
                      {w.label ?? short(w.address, 8)}
                    </Link>
                    <NetworkTag slug={w.network} />
                    {w.profile?.dataMode === "DEMO" ? <Badge tone="demo">demo</Badge> : null}
                    {!w.enabled ? <Badge>paused</Badge> : null}
                    {w.unread ? <Badge tone="accent">{w.unread} new</Badge> : null}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {(w.profile?.labels ?? []).map((l) => (
                      <Badge key={l}>{labelText(l)}</Badge>
                    ))}
                  </div>
                </div>
                <div className="text-right text-xs">
                  <div className={cn("num", pnlClass(w.profile?.realizedPnlUsd))}>{fmtUsd(w.profile?.realizedPnlUsd, { sign: true })}</div>
                  <div className="text-muted">win {fmtPct(w.profile?.winRate)}</div>
                </div>
                <div className="w-36 text-right text-[11px] text-muted">
                  {w.lastCheckedAt ? `checked ${timeAgo(w.lastCheckedAt)}` : "not checked yet"}
                  {w.lastError ? <div className="truncate text-down" title={w.lastError}>{w.lastError}</div> : null}
                </div>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => run(w.id, () => api(`/api/watchlist/${w.id}/check`, { method: "POST" }))}>
                    {busy === w.id ? <Loader2 className="animate-spin" /> : <RefreshCw />} Check now
                  </Button>
                  <Button size="sm" variant="ghost" aria-label="Alert settings" onClick={() => setEditing(editing === w.id ? null : w.id)}>
                    <Settings2 />
                  </Button>
                  <Button size="sm" variant="ghost" aria-label="Remove" disabled={busy !== null} onClick={() => run(w.id, () => api(`/api/watchlist/${w.id}`, { method: "DELETE" }))}>
                    <Trash2 />
                  </Button>
                </div>
              </div>
              {editing === w.id ? <ThresholdEditor item={w} onSaved={() => { setEditing(null); void q.refetch(); }} /> : null}
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}

function ThresholdEditor({ item, onSaved }: { item: Item; onSaved: () => void }) {
  const [t, setT] = useState<Thresholds>(item.thresholds);
  const [label, setLabel] = useState(item.label ?? "");
  const [enabled, setEnabled] = useState(item.enabled);
  const [err, setErr] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);
  const num = (k: keyof Thresholds, v: string) => setT({ ...t, [k]: Number(v) });
  const save = async () => {
    setSaving(true);
    setErr(null);
    try {
      await api(`/api/watchlist/${item.id}`, { method: "PATCH", json: { label: label || null, enabled, ...(item.customAllowed ? { thresholds: t } : {}) } });
      onSaved();
    } catch (e) {
      setErr(e as ApiError);
    } finally {
      setSaving(false);
    }
  };
  const field = "flex items-center justify-between gap-3 text-xs text-fg-2";
  return (
    <div className="border-t border-line bg-panel-2/50 px-4 py-3">
      <PanelHeader className="border-0 px-0 pt-0" title="Alert settings" subtitle={item.customAllowed ? "Thresholds apply to this wallet only." : "Custom thresholds require Pro on live networks. Defaults are shown."} />
      <div className="grid gap-x-8 gap-y-2.5 md:grid-cols-2 xl:grid-cols-3">
        <label className={field}>
          Name
          <Input value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} className="w-44" />
        </label>
        <label className={field}>
          Monitoring enabled
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        </label>
        <fieldset disabled={!item.customAllowed} className="contents">
          <label className={field}>
            Alert on first buy of a new token
            <input type="checkbox" checked={t.newToken} onChange={(e) => setT({ ...t, newToken: e.target.checked })} />
          </label>
          <label className={field}>
            Large transaction above (USD)
            <Input type="number" min={0} value={t.largeTxUsd} onChange={(e) => num("largeTxUsd", e.target.value)} className="num w-28" />
          </label>
          <label className={field}>
            Disposal above (USD)
            <Input type="number" min={0} value={t.disposalUsd} onChange={(e) => num("disposalUsd", e.target.value)} className="num w-28" />
          </label>
          <label className={field}>
            …or share of position sold
            <Input type="number" min={0.01} max={1} step={0.05} value={t.disposalShare} onChange={(e) => num("disposalShare", e.target.value)} className="num w-28" />
          </label>
          <label className={field}>
            Alert on new counterparties
            <input type="checkbox" checked={t.newCounterparty} onChange={(e) => setT({ ...t, newCounterparty: e.target.checked })} />
          </label>
          <label className={field}>
            Alert on behaviour changes
            <input type="checkbox" checked={t.behaviorChange} onChange={(e) => setT({ ...t, behaviorChange: e.target.checked })} />
          </label>
          <label className={field}>
            Score change of at least (points)
            <Input type="number" min={1} max={100} value={t.scoreDelta} onChange={(e) => num("scoreDelta", e.target.value)} className="num w-28" />
          </label>
          <label className={field}>
            Accumulation: buys into one token (0 = off)
            <Input type="number" min={0} max={50} value={t.accumulationBuys} onChange={(e) => num("accumulationBuys", e.target.value)} className="num w-28" />
          </label>
        </fieldset>
      </div>
      <ErrorNote error={err} className="mt-3" />
      <div className="mt-3 flex justify-end">
        <Button size="sm" variant="primary" onClick={save} disabled={saving}>
          {saving ? <Loader2 className="animate-spin" /> : null} Save
        </Button>
      </div>
    </div>
  );
}
