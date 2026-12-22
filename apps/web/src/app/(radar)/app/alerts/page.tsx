"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { ALERT_TYPE_INFO, type AlertTypeName } from "@radar/core/alert-schema";
import { getChain, parseAddress } from "@radar/chains";
import { api, ApiError } from "@/lib/client/api";
import { PageHeader } from "@/components/radar/page-header";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Address, ChainBadge } from "@/components/radar/address";
import { ChainSelect } from "@/components/radar/chain-select";
import { useNetwork } from "@/components/radar/network";
import { EmptyState, ErrorState, LoadingRows } from "@/components/radar/states";
import { RequireAuth } from "@/components/radar/require-auth";
import { fmtDate, timeAgo } from "@/lib/utils";

interface Rule {
  id: string;
  name: string;
  type: AlertTypeName;
  chainId: number;
  target: string;
  params: Record<string, unknown>;
  enabled: boolean;
  cooldownSec: number;
  lastTriggeredAt: string | null;
  lastEvaluatedAt: string | null;
  _count: { events: number };
}
interface HistoryRow {
  id: string;
  title: string;
  body: string;
  triggeredAt: string;
  payload: { url?: string };
  rule: { name: string; type: string; chainId: number };
  deliveries: { channel: string; status: string; attempts: number; lastError: string | null }[];
}

const PARAM_FIELDS: Record<AlertTypeName, { key: string; label: string; type: "number" | "text" | "select"; options?: string[]; placeholder?: string; required?: boolean }[]> = {
  WALLET_TRANSFER: [
    { key: "direction", label: "Direction", type: "select", options: ["any", "in", "out"] },
    { key: "minAmount", label: "Min token amount", type: "text", placeholder: "e.g. 1000" },
    { key: "minUsd", label: "Min USD (stablecoin transfers)", type: "number" },
    { key: "token", label: "Only this token (0x…)", type: "text" },
  ],
  LARGE_SWAP: [{ key: "minUsd", label: "Min swap USD", type: "number", required: true, placeholder: "50000" }],
  LIQUIDITY_REMOVAL: [{ key: "minUsd", label: "Min removed USD (0 = any)", type: "number", placeholder: "0" }],
  NEW_CONTRACT: [],
  OWNERSHIP_CHANGE: [],
  PRICE_MOVE: [
    { key: "pct", label: "Move % threshold", type: "number", required: true, placeholder: "10" },
    { key: "windowMin", label: "Window (minutes)", type: "number", placeholder: "60" },
  ],
  HOLDER_CONCENTRATION: [{ key: "top10ChangePct", label: "Top-10 share change (pts)", type: "number", required: true, placeholder: "5" }],
};

function RuleDialog({ open, onOpenChange, initial }: { open: boolean; onOpenChange: (o: boolean) => void; initial?: Partial<Rule> & { chain?: string } }) {
  const qc = useQueryClient();
  const { chain: net } = useNetwork();
  const editing = !!initial?.id;
  const [type, setType] = useState<AlertTypeName>(initial?.type ?? "WALLET_TRANSFER");
  const [name, setName] = useState(initial?.name ?? "");
  const [chain, setChain] = useState(initial?.chain ?? (initial?.chainId ? getChain(initial.chainId)!.slug : net.slug));
  const [target, setTarget] = useState(initial?.target ?? "");
  const [cooldown, setCooldown] = useState(String(initial?.cooldownSec ?? 300));
  const [params, setParams] = useState<Record<string, string>>(Object.fromEntries(Object.entries(initial?.params ?? {}).map(([k, v]) => [k, String(v)])));
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      const p: Record<string, unknown> = {};
      for (const f of PARAM_FIELDS[type]) {
        const v = params[f.key];
        if (v == null || v === "") continue;
        p[f.key] = f.type === "number" ? Number(v) : v;
      }
      if (editing) return api.patch(`/api/alerts/${initial!.id}`, { name, params: p, cooldownSec: Number(cooldown) });
      return api.post("/api/alerts", { name: name || `${ALERT_TYPE_INFO[type].label}`, type, chain, target, params: p, cooldownSec: Number(cooldown) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["alerts"] });
      onOpenChange(false);
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : String(e)),
  });
  const targetOk = editing || !!parseAddress(target);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={editing ? "Edit alert" : "New alert"} description={ALERT_TYPE_INFO[type].description}>
        <form
          className="space-y-3"
          data-testid="alert-form"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            if (!targetOk) return setError("Target must be a valid EVM address");
            for (const f of PARAM_FIELDS[type]) if (f.required && !params[f.key]) return setError(`${f.label} is required`);
            save.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="a-type">Type</Label>
              <NativeSelect id="a-type" className="w-full" value={type} disabled={editing} onChange={(e) => { setType(e.target.value as AlertTypeName); setParams({}); }}>
                {Object.entries(ALERT_TYPE_INFO).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label>Network</Label>
              {editing ? <div className="pt-2"><ChainBadge chain={chain} /></div> : <ChainSelect value={chain} onChange={setChain} className="w-full" />}
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="a-target">{ALERT_TYPE_INFO[type].target}</Label>
            <Input id="a-target" className="font-mono" value={target} disabled={editing} onChange={(e) => setTarget(e.target.value)} placeholder="0x…" aria-invalid={!targetOk && !!target} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="a-name">Name</Label>
            <Input id="a-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={ALERT_TYPE_INFO[type].label} maxLength={80} />
          </div>
          {PARAM_FIELDS[type].map((f) => (
            <div key={f.key} className="space-y-1">
              <Label htmlFor={`p-${f.key}`}>{f.label}</Label>
              {f.type === "select" ? (
                <NativeSelect id={`p-${f.key}`} className="w-full" value={params[f.key] ?? f.options![0]} onChange={(e) => setParams({ ...params, [f.key]: e.target.value })}>
                  {f.options!.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </NativeSelect>
              ) : (
                <Input id={`p-${f.key}`} inputMode={f.type === "number" ? "decimal" : undefined} value={params[f.key] ?? ""} placeholder={f.placeholder} onChange={(e) => setParams({ ...params, [f.key]: e.target.value })} />
              )}
            </div>
          ))}
          <div className="space-y-1">
            <Label htmlFor="a-cd">Cooldown (seconds between notifications)</Label>
            <Input id="a-cd" inputMode="numeric" value={cooldown} onChange={(e) => setCooldown(e.target.value.replace(/\D/g, ""))} />
          </div>
          {error && <p className="text-sm text-danger" role="alert">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : editing ? "Save changes" : "Create alert"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AlertsInner() {
  const sp = useSearchParams();
  const qc = useQueryClient();
  const [dialog, setDialog] = useState<{ open: boolean; initial?: Partial<Rule> & { chain?: string } }>({ open: false });
  useEffect(() => {
    const t = sp.get("new");
    if (t && t in ALERT_TYPE_INFO) setDialog({ open: true, initial: { type: t as AlertTypeName, chain: sp.get("chain") ?? undefined, target: sp.get("target") ?? "" } });
  }, [sp]);
  const rules = useQuery({ queryKey: ["alerts"], queryFn: async () => (await api.get<Rule[]>("/api/alerts")).data });
  const history = useInfiniteQuery({
    queryKey: ["alerts", "history"],
    queryFn: ({ pageParam }) => api.get<HistoryRow[]>(`/api/alerts/history${pageParam ? `?cursor=${pageParam}` : ""}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (l) => l.meta?.cursor ?? undefined,
    refetchInterval: 30_000,
  });
  const toggle = useMutation({ mutationFn: (r: Rule) => api.patch(`/api/alerts/${r.id}`, { enabled: !r.enabled }), onSuccess: () => qc.invalidateQueries({ queryKey: ["alerts"] }) });
  const del = useMutation({ mutationFn: (id: string) => api.del(`/api/alerts/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ["alerts"] }) });
  const hist = history.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <>
      <Tabs defaultValue={sp.get("tab") ?? "rules"}>
        <TabsList>
          <TabsTrigger value="rules">Rules</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
        <TabsContent value="rules">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Alert rules</CardTitle>
                <CardDescription>Evaluated by the background worker every 30 seconds against indexed events and live reads.</CardDescription>
              </div>
              <Button size="sm" onClick={() => setDialog({ open: true })} data-testid="new-alert">
                <Plus /> New alert
              </Button>
            </CardHeader>
            {rules.isLoading ? (
              <LoadingRows />
            ) : rules.error ? (
              <ErrorState error={rules.error} className="m-4" />
            ) : !rules.data!.length ? (
              <EmptyState title="No alert rules yet">Create a rule for a wallet, token, pool or deployer.</EmptyState>
            ) : (
              <Table data-testid="alert-rules">
                <THead>
                  <tr>
                    <TH>On</TH>
                    <TH>Name</TH>
                    <TH>Type</TH>
                    <TH>Target</TH>
                    <TH className="text-right">Fired</TH>
                    <TH className="text-right">Last evaluated</TH>
                    <TH />
                  </tr>
                </THead>
                <TBody>
                  {rules.data!.map((r) => (
                    <TR key={r.id}>
                      <TD>
                        <Switch checked={r.enabled} onCheckedChange={() => toggle.mutate(r)} aria-label={`Toggle ${r.name}`} />
                      </TD>
                      <TD className="font-medium">{r.name}</TD>
                      <TD>
                        <Badge>{ALERT_TYPE_INFO[r.type].label}</Badge>
                      </TD>
                      <TD>
                        <span className="flex items-center gap-2">
                          <ChainBadge chain={r.chainId} />
                          <Address address={r.target} chain={r.chainId} />
                        </span>
                      </TD>
                      <TD className="num text-right">{r._count.events}</TD>
                      <TD className="text-right text-xs text-muted">{r.lastEvaluatedAt ? timeAgo(r.lastEvaluatedAt) : "Not yet (worker)"}</TD>
                      <TD className="text-right">
                        <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setDialog({ open: true, initial: r })}>
                          <Pencil />
                        </Button>
                        <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => confirm(`Delete "${r.name}"?`) && del.mutate(r.id)}>
                          <Trash2 />
                        </Button>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </TabsContent>
        <TabsContent value="history">
          <Card>
            {history.isLoading ? (
              <LoadingRows />
            ) : history.error ? (
              <ErrorState error={history.error} className="m-4" />
            ) : !hist.length ? (
              <EmptyState title="No alerts have fired yet" />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>Alert</TH>
                    <TH>Rule</TH>
                    <TH>Delivery</TH>
                    <TH className="text-right">Triggered</TH>
                  </tr>
                </THead>
                <TBody>
                  {hist.map((h) => (
                    <TR key={h.id}>
                      <TD className="whitespace-normal">
                        <div className="font-medium">{h.title}</div>
                        <div className="text-xs text-muted">{h.body}</div>
                        {h.payload?.url && (
                          <a className="text-xs text-primary hover:underline" href={h.payload.url} target="_blank" rel="noreferrer noopener">
                            View transaction
                          </a>
                        )}
                      </TD>
                      <TD className="text-xs">
                        {h.rule.name}
                        <div>
                          <ChainBadge chain={h.rule.chainId} />
                        </div>
                      </TD>
                      <TD className="space-x-1">
                        {h.deliveries.map((d) => (
                          <Badge key={d.channel} tone={d.status === "DELIVERED" ? "green" : d.status === "FAILED" ? "danger" : "warn"} title={d.lastError ?? `${d.attempts} attempt(s)`}>
                            {d.channel === "IN_APP" ? "in-app" : "webhook"}: {d.status.toLowerCase()}
                          </Badge>
                        ))}
                      </TD>
                      <TD className="text-right text-xs text-muted">{fmtDate(h.triggeredAt)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
            {history.hasNextPage && (
              <div className="border-t border-border p-3 text-center">
                <Button size="sm" variant="secondary" onClick={() => history.fetchNextPage()}>
                  Load more
                </Button>
              </div>
            )}
          </Card>
        </TabsContent>
      </Tabs>
      {dialog.open && <RuleDialog key={dialog.initial?.id ?? "new"} open onOpenChange={(o) => setDialog({ open: o })} initial={dialog.initial} />}
    </>
  );
}

export default function AlertsPage() {
  return (
    <>
      <PageHeader eyebrow="Radar Alerts" title="Alerts" description="Persistent monitoring rules with deduplicated events and tracked delivery. A notification is only marked delivered when delivery actually succeeds." />
      <RequireAuth feature="alerts">
        <Suspense fallback={<LoadingRows />}>
          <AlertsInner />
        </Suspense>
      </RequireAuth>
    </>
  );
}
