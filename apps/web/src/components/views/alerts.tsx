"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plus, Trash2 } from "lucide-react";
import { api, ApiError, qs } from "@/lib/client";
import { ago, dateTime, short } from "@/lib/format";
import { useMe } from "../providers";
import { Badge, Button, Card, Empty, ErrorState, Field, Input, PageHeader, Rows, Segmented, Select } from "../ui";

type AlertType = "WALLET_ACTIVITY" | "WHALE_TRANSFER" | "NEW_ETCHING" | "CONCENTRATION_CHANGE" | "VOLUME_SPIKE" | "WALLET_DISTRIBUTING";
interface Rule { id: string; name: string; type: AlertType; target: string | null; params: Record<string, unknown>; channels: string[]; enabled: boolean; cooldownSec: number; cursorHeight: number | null; lastTriggeredAt: string | null; createdAt: string; _count: { events: number } }
interface RulesResp { rules: Rule[]; types: { type: AlertType; description: string; target: "address" | "rune" | "rune?" | "none" }[] }
interface Notif { id: string; readAt: string | null; createdAt: string; title: string; body: string; payload: Record<string, unknown>; height: number | null; rule: { id: string; name: string; type: string }; channels: { channel: string; status: string; lastError: string | null; attempts: number }[] }

const TYPE_NAMES: Record<AlertType, string> = {
  WALLET_ACTIVITY: "Wallet activity",
  WHALE_TRANSFER: "Whale transfer",
  NEW_ETCHING: "New etching",
  CONCENTRATION_CHANGE: "Concentration change",
  VOLUME_SPIKE: "Volume spike",
  WALLET_DISTRIBUTING: "Wallet distributing",
};

type F = { key: string; label: string; kind: "number" | "percent" | "text" | "bool" | "select" | "rune"; def: unknown; options?: string[]; hint?: string };
const FIELDS: Record<AlertType, F[]> = {
  WALLET_ACTIVITY: [
    { key: "direction", label: "Direction", kind: "select", def: "any", options: ["any", "in", "out"] },
    { key: "runeId", label: "Only this rune (optional)", kind: "rune", def: "" },
    { key: "minShare", label: "Minimum size, % of supply", kind: "percent", def: 0 },
  ],
  WHALE_TRANSFER: [{ key: "minShare", label: "Minimum transfer, % of supply", kind: "percent", def: 1 }],
  NEW_ETCHING: [
    { key: "nameContains", label: "Name contains (optional)", kind: "text", def: "" },
    { key: "mintableOnly", label: "Only with open mint terms", kind: "bool", def: false },
    { key: "minPremineShare", label: "Minimum premine, % of max supply", kind: "percent", def: 0 },
  ],
  CONCENTRATION_CHANGE: [
    { key: "deltaPp", label: "Top-10 share change, percentage points", kind: "number", def: 5 },
    { key: "windowBlocks", label: "Over blocks", kind: "number", def: 144, hint: "144 blocks ≈ 1 day" },
  ],
  VOLUME_SPIKE: [
    { key: "multiple", label: "Multiple of baseline", kind: "number", def: 3 },
    { key: "windowBlocks", label: "Recent window, blocks", kind: "number", def: 6 },
    { key: "baselineBlocks", label: "Baseline, blocks", kind: "number", def: 288 },
    { key: "minTxs", label: "Minimum txs in window", kind: "number", def: 5 },
  ],
  WALLET_DISTRIBUTING: [
    { key: "minShed", label: "Net outflow, % of position", kind: "percent", def: 25 },
    { key: "windowBlocks", label: "Over blocks", kind: "number", def: 432 },
    { key: "runeId", label: "Only this rune (optional)", kind: "rune", def: "" },
  ],
};
const CHANNELS = [
  { id: "IN_APP", label: "In-app" },
  { id: "WEBHOOK", label: "Webhook" },
  { id: "TELEGRAM", label: "Telegram" },
  { id: "EMAIL", label: "Email" },
];

export function AlertsView() {
  const me = useMe();
  const sp = useSearchParams();
  const [tab, setTab] = useState<"feed" | "rules">(sp.get("new") ? "rules" : "feed");
  if (me.data && !me.data.user) return <div><PageHeader title="Alerts" /><Card><Empty title="Sign in to create alerts"><Link href="/login" className="text-accent">Sign in</Link> to watch wallets, whale transfers, new etchings, concentration changes and volume spikes.</Empty></Card></div>;
  return (
    <div className="space-y-4">
      <PageHeader title="Alerts Center" sub="Rules are evaluated against each newly indexed block. In-app delivery is immediate; webhook and Telegram deliveries are queued and retried." actions={<Segmented value={tab} onChange={setTab} options={[{ value: "feed", label: "Notifications" }, { value: "rules", label: "Rules" }]} />} />
      {tab === "feed" ? <Feed /> : <Rules initialType={(sp.get("new") as AlertType) || null} initialTarget={sp.get("target") ?? ""} />}
    </div>
  );
}

function Feed() {
  const qc = useQueryClient();
  const [unread, setUnread] = useState(false);
  const q = useInfiniteQuery({
    queryKey: ["notifications", unread],
    queryFn: ({ pageParam }) => api<{ unread: number; items: Notif[]; nextBefore: string | null }>(`/api/alerts/notifications${qs({ unread: unread || undefined, before: pageParam })}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (l) => l.nextBefore ?? undefined,
  });
  const mark = useMutation({ mutationFn: (b: { ids?: string[]; all?: boolean }) => api("/api/alerts/notifications", { method: "POST", body: b }), onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }) });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <Card title={`Notifications${q.data ? ` · ${q.data.pages[0]!.unread} unread` : ""}`} action={<><Segmented size="sm" value={unread ? "u" : "a"} onChange={(v) => setUnread(v === "u")} options={[{ value: "a", label: "All" }, { value: "u", label: "Unread" }]} /><Button size="sm" onClick={() => mark.mutate({ all: true })} loading={mark.isPending}>Mark all read</Button></>}>
      {q.isError ? <ErrorState error={q.error} /> : !q.data ? <Rows /> : items.length === 0 ? <Empty title="No notifications yet">Notifications appear when a rule matches a newly indexed block. Rules start from the block they were created at.</Empty> : (
        <ul className="divide-y divide-line">
          {items.map((n) => (
            <li key={n.id} className="flex gap-3 py-3">
              <span className={`mt-1.5 size-1.5 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-accent"}`} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-medium">{n.title}</span><Badge>{n.rule.name}</Badge></div>
                <p className="mt-0.5 break-words text-xs text-muted">{n.body}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-faint">
                  {n.height && <span>block {n.height.toLocaleString("en-US")}</span>}<span>{ago(n.createdAt)}</span>
                  {typeof n.payload.txid === "string" && <Link className="hover:text-accent" href={`/tx/${n.payload.txid}`}>tx {short(n.payload.txid)}</Link>}
                  {typeof n.payload.runeId === "string" && <Link className="hover:text-accent" href={`/runes/${encodeURIComponent(n.payload.runeId)}`}>rune {n.payload.runeId}</Link>}
                  {n.channels.map((c) => <Badge key={c.channel} tone={c.status === "DELIVERED" ? "up" : c.status === "FAILED" ? "down" : c.status === "SKIPPED" ? "warn" : "neutral"} title={c.lastError ?? undefined}>{c.channel.toLowerCase()} {c.status.toLowerCase()}</Badge>)}
                </div>
              </div>
              {!n.readAt && <button onClick={() => mark.mutate({ ids: [n.id] })} className="text-faint hover:text-ink" aria-label="Mark read"><Check className="size-4" /></button>}
            </li>
          ))}
        </ul>
      )}
      {q.hasNextPage && <div className="mt-2 flex justify-center"><Button size="sm" onClick={() => q.fetchNextPage()} loading={q.isFetchingNextPage}>Older</Button></div>}
    </Card>
  );
}

function Rules({ initialType, initialTarget }: { initialType: AlertType | null; initialTarget: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["alert-rules"], queryFn: () => api<RulesResp>("/api/alerts/rules") });
  const [creating, setCreating] = useState(!!initialType);
  const toggle = useMutation({ mutationFn: (r: Rule) => api(`/api/alerts/rules/${r.id}`, { method: "PATCH", body: { enabled: !r.enabled } }), onSuccess: () => qc.invalidateQueries({ queryKey: ["alert-rules"] }) });
  const del = useMutation({ mutationFn: (id: string) => api(`/api/alerts/rules/${id}`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["alert-rules"] }) });
  return (
    <div className="space-y-4">
      {creating && q.data ? <RuleForm types={q.data.types} initialType={initialType ?? "WHALE_TRANSFER"} initialTarget={initialTarget} onDone={() => setCreating(false)} /> : <Button variant="primary" onClick={() => setCreating(true)}><Plus className="size-4" />New rule</Button>}
      <Card title="Your rules">
        {q.isError ? <ErrorState error={q.error} /> : !q.data ? <Rows /> : q.data.rules.length === 0 ? <Empty title="No alert rules yet" /> : (
          <ul className="divide-y divide-line">
            {q.data.rules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-medium">{r.name}</span><Badge tone="accent">{TYPE_NAMES[r.type]}</Badge>{!r.enabled && <Badge>paused</Badge>}</div>
                  <div className="mt-0.5 text-xs text-muted">{r.target ? <span className="font-mono">{short(r.target, 12, 8)}</span> : "All runes"} · {Object.entries(r.params).map(([k, v]) => `${k}=${String(v)}`).join(", ") || "defaults"}</div>
                  <div className="mt-0.5 text-[11px] text-faint">{r.channels.join(", ").toLowerCase()} · {r._count.events} fired · {r.cursorHeight ? `evaluated to block ${r.cursorHeight.toLocaleString("en-US")}` : "starts at next indexed block"}{r.lastTriggeredAt && ` · last ${dateTime(r.lastTriggeredAt)}`}</div>
                </div>
                <Button size="sm" onClick={() => toggle.mutate(r)}>{r.enabled ? "Pause" : "Resume"}</Button>
                <Button size="sm" variant="danger" onClick={() => del.mutate(r.id)} aria-label="Delete rule"><Trash2 className="size-3.5" /></Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function RuleForm({ types, initialType, initialTarget, onDone }: { types: RulesResp["types"]; initialType: AlertType; initialTarget: string; onDone: () => void }) {
  const qc = useQueryClient();
  const me = useMe();
  const [type, setType] = useState<AlertType>(initialType);
  const [name, setName] = useState("");
  const [target, setTarget] = useState(initialTarget);
  const [channels, setChannels] = useState<string[]>(["IN_APP"]);
  const [cooldown, setCooldown] = useState(0);
  const [vals, setVals] = useState<Record<string, unknown>>({});
  const meta = types.find((t) => t.type === type)!;
  const prefs = me.data?.user?.preferences ?? {};
  const create = useMutation({
    mutationFn: () => {
      const params: Record<string, unknown> = {};
      for (const f of FIELDS[type]) {
        const v = vals[f.key] ?? f.def;
        if (v === "" || v === undefined) continue;
        params[f.key] = f.kind === "percent" ? Number(v) / 100 : f.kind === "number" ? Number(v) : v;
      }
      return api("/api/alerts/rules", { method: "POST", body: { name: name || TYPE_NAMES[type], type, target: meta.target === "none" ? null : target.trim() || null, params, channels, cooldownSec: cooldown } });
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["alert-rules"] }); onDone(); },
  });
  return (
    <Card title="New alert rule" sub={meta.description} action={<Button size="sm" variant="ghost" onClick={onDone}>Cancel</Button>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Type"><Select value={type} onChange={(e) => { setType(e.target.value as AlertType); setVals({}); }} className="w-full">{types.map((t) => <option key={t.type} value={t.type}>{TYPE_NAMES[t.type]}</option>)}</Select></Field>
          <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={TYPE_NAMES[type]} maxLength={80} /></Field>
          {meta.target !== "none" && (
            <Field label={meta.target === "address" ? "Wallet address" : meta.target === "rune" ? "Rune (name or id)" : "Rune (optional, blank = all runes)"}>
              <Input value={target} onChange={(e) => setTarget(e.target.value)} required={meta.target === "address" || meta.target === "rune"} placeholder={meta.target === "address" ? "bc1…" : "e.g. 840000:3"} />
            </Field>
          )}
        </div>
        <div className="grid gap-4 md:grid-cols-4">
          {FIELDS[type].map((f) => (
            <Field key={f.key} label={f.label} hint={f.hint}>
              {f.kind === "bool" ? (
                <input type="checkbox" checked={Boolean(vals[f.key] ?? f.def)} onChange={(e) => setVals({ ...vals, [f.key]: e.target.checked })} className="accent-[var(--color-accent)]" />
              ) : f.kind === "select" ? (
                <Select value={String(vals[f.key] ?? f.def)} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} className="w-full">{f.options!.map((o) => <option key={o}>{o}</option>)}</Select>
              ) : (
                <Input type={f.kind === "number" || f.kind === "percent" ? "number" : "text"} step="any" value={String(vals[f.key] ?? f.def)} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} />
              )}
            </Field>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-6">
          <Field label="Deliver to">
            <div className="flex flex-wrap gap-3 text-sm">
              {CHANNELS.map((c) => (
                <label key={c.id} className="inline-flex items-center gap-1.5">
                  <input type="checkbox" className="accent-[var(--color-accent)]" checked={channels.includes(c.id)} disabled={c.id === "IN_APP"} onChange={(e) => setChannels(e.target.checked ? [...channels, c.id] : channels.filter((x) => x !== c.id))} />
                  {c.label}
                </label>
              ))}
            </div>
          </Field>
          <Field label="Cooldown (seconds)"><Input type="number" min={0} value={cooldown} onChange={(e) => setCooldown(Number(e.target.value))} className="w-32" /></Field>
        </div>
        {channels.includes("WEBHOOK") && !prefs.webhookUrl && <p className="text-xs text-warn">No webhook URL is set. <Link className="underline" href="/settings">Add one in Settings</Link> or webhook deliveries will be skipped.</p>}
        {channels.includes("TELEGRAM") && !prefs.telegramChatId && <p className="text-xs text-warn">No Telegram chat id is set. <Link className="underline" href="/settings">Add one in Settings</Link>; the server also needs TELEGRAM_BOT_TOKEN.</p>}
        {channels.includes("EMAIL") && <p className="text-xs text-faint">Email delivery needs an email provider configured on the server; until then email deliveries are recorded as skipped.</p>}
        {create.isError && <p className="text-xs text-down">{(create.error as ApiError).message}</p>}
        <Button variant="primary" loading={create.isPending}>Create rule</Button>
      </form>
    </Card>
  );
}
