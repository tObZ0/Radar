"use client";
import { useState } from "react";
import { Copy, Mail, Plus, Send, Trash2, Webhook, MessageCircle } from "lucide-react";
import { api, ApiError, useApi } from "@/lib/client/api";
import { Badge, Button, Empty, ErrorNote, Input, Panel, PanelHeader, Segmented, Select, Skeleton } from "@/components/ui/primitives";
import { cn, timeAgo } from "@/lib/utils";

type Kind = "WEBHOOK" | "TELEGRAM" | "EMAIL";
type Severity = "info" | "notable" | "high";
interface Channel {
  id: string;
  kind: Kind;
  name: string;
  target: string;
  enabled: boolean;
  minSeverity: Severity;
  kinds: string[];
  verifiedAt: string | null;
  verificationPending: boolean;
  lastError: string | null;
  lastErrorAt: string | null;
  lastSuccessAt: string | null;
  scope: "live" | "demo-only";
  counts: { pending: number; sent: number; failed: number };
}
interface ChannelsData {
  items: Channel[];
  limits: { channels: number; freeWebhooks: number; alertDelivery: boolean };
  status: { telegram: boolean; email: boolean; emailDevLog: boolean; webhookHttpsOnly: boolean };
}

const ICON: Record<Kind, React.ReactNode> = { WEBHOOK: <Webhook />, TELEGRAM: <MessageCircle />, EMAIL: <Mail /> };
const KIND_NAME: Record<Kind, string> = { WEBHOOK: "Webhook", TELEGRAM: "Telegram", EMAIL: "Email" };
const PLACEHOLDER: Record<Kind, string> = { WEBHOOK: "https://example.com/hooks/wallet-dna", TELEGRAM: "Chat id, e.g. 123456789", EMAIL: "you@example.com" };

function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const run = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const n = await fn();
      if (n) setNotice(n);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, "ERROR", (e as Error).message));
    } finally {
      setBusy(null);
    }
  };
  return { busy, error, notice, run };
}

export function ChannelsPanel() {
  const q = useApi<ChannelsData>(["channels"], "/api/channels", { refetchInterval: 30_000 });
  const a = useAction();
  const [adding, setAdding] = useState(false);
  const [secret, setSecret] = useState<{ name: string; value: string } | null>(null);
  const [createdNote, setCreatedNote] = useState<string | null>(null);
  const d = q.data;
  const refresh = () => void q.refetch();

  return (
    <Panel>
      <PanelHeader
        title="Notification channels"
        subtitle="Deliver new alerts to a signed webhook, a Telegram chat or an email address. Alerts always remain visible here."
        right={
          <Button size="sm" variant="secondary" disabled={!d || d.items.length >= d.limits.channels} onClick={() => setAdding((v) => !v)}>
            <Plus /> Add channel
          </Button>
        }
      />
      {d && !d.limits.alertDelivery ? (
        <p className="border-b border-line bg-panel-2 px-4 py-2 text-xs text-muted">
          Free plan: {d.limits.freeWebhooks} webhook delivers every alert. Telegram and email channels deliver Demo network alerts only (marked [DEMO]) for evaluation; live-network delivery to them requires Pro. Up to {d.limits.channels} channels.
        </p>
      ) : null}
      {secret ? (
        <div className="border-b border-line bg-accent/[0.04] px-4 py-3 text-xs">
          <div className="font-medium text-fg">Signing secret for {secret.name}</div>
          <p className="mt-0.5 text-muted">Copy it now: it is not shown again. Verify the X-DNA-Signature header (t=&lt;ts&gt;,v1=HMAC-SHA256 of &quot;t.body&quot;) on every request.</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="mono min-w-0 flex-1 truncate rounded-md border border-line bg-panel-2 px-2 py-1 text-[11.5px] text-fg" data-testid="webhook-secret">
              {secret.value}
            </code>
            <Button size="sm" variant="outline" onClick={() => void navigator.clipboard?.writeText(secret.value)} aria-label="Copy secret">
              <Copy /> Copy
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSecret(null)}>
              Done
            </Button>
          </div>
        </div>
      ) : null}
      {adding && d ? (
        <AddChannel
          status={d.status}
          onCancel={() => setAdding(false)}
          onCreated={(r) => {
            setAdding(false);
            if (r.secret) setSecret({ name: r.name, value: r.secret });
            setCreatedNote(r.note);
            refresh();
          }}
        />
      ) : null}
      <div className="space-y-2 px-4 pt-3 empty:hidden">
        <ErrorNote error={a.error} />
        {createdNote ? <div className="rounded-md border border-warn/25 bg-warn-soft px-3 py-2 text-xs text-warn">{createdNote}</div> : null}
        {a.notice ? <div className="rounded-md border border-up/25 bg-up-soft px-3 py-2 text-xs text-up">{a.notice}</div> : null}
      </div>
      {q.isLoading ? (
        <Skeleton className="m-4 h-24" />
      ) : q.error ? (
        <ErrorNote error={q.error} className="m-4" />
      ) : !d?.items.length ? (
        <Empty icon={<Send />} title="No channels yet">
          Alerts are shown in the app only. Add a webhook, Telegram chat or email address to be notified elsewhere.
        </Empty>
      ) : (
        <ul className="divide-y divide-line" data-testid="channel-list">
          {d.items.map((c) => (
            <ChannelRow
              key={c.id}
              c={c}
              status={d.status}
              busy={a.busy}
              act={(key, fn) =>
                a.run(key, async () => {
                  try {
                    return await fn();
                  } finally {
                    refresh();
                  }
                })
              }
              onSecret={(value) => setSecret({ name: c.name, value })}
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function ChannelRow({ c, status, busy, act, onSecret }: { c: Channel; status: ChannelsData["status"]; busy: string | null; act: (key: string, fn: () => Promise<string | void>) => Promise<void>; onSecret: (s: string) => void }) {
  const [code, setCode] = useState("");
  const unavailable = (c.kind === "TELEGRAM" && !status.telegram) || (c.kind === "EMAIL" && !status.email);
  const health = !c.enabled ? (
    <Badge>paused</Badge>
  ) : unavailable ? (
    <Badge tone="warn">not configured on server</Badge>
  ) : c.kind === "EMAIL" && !c.verifiedAt ? (
    <Badge tone="warn">unverified</Badge>
  ) : c.lastError && (!c.lastSuccessAt || (c.lastErrorAt && c.lastErrorAt > c.lastSuccessAt)) ? (
    <Badge tone="down">failing</Badge>
  ) : c.lastSuccessAt ? (
    <Badge tone="up">delivering</Badge>
  ) : (
    <Badge tone="accent">ready</Badge>
  );
  const patch = (body: object) => api<{ secret: string | null }>(`/api/channels/${c.id}`, { method: "PATCH", json: body });
  return (
    <li className="px-4 py-3" data-testid="channel-row">
      <div className="flex flex-wrap items-start gap-3">
        <span className={cn("mt-0.5 text-muted [&_svg]:size-4", c.enabled ? "" : "opacity-50")}>{ICON[c.kind]}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-medium text-fg">{c.name}</span>
            <Badge>{KIND_NAME[c.kind]}</Badge>
            {health}
            {c.scope === "demo-only" ? <Badge tone="demo">demo alerts only</Badge> : null}
          </div>
          <div className="mono mt-0.5 truncate text-[11.5px] text-fg-2">{c.target}</div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-faint">
            <span>
              <span className="num text-fg-2">{c.counts.sent}</span> sent · <span className="num text-fg-2">{c.counts.pending}</span> pending · <span className={cn("num", c.counts.failed ? "text-down" : "text-fg-2")}>{c.counts.failed}</span> failed
            </span>
            {c.lastSuccessAt ? <span>last delivered {timeAgo(c.lastSuccessAt)}</span> : null}
            {c.verifiedAt && c.kind !== "EMAIL" ? <span>test passed {timeAgo(c.verifiedAt)}</span> : null}
          </div>
          {c.lastError ? (
            <p className="mt-1 text-[11.5px] text-down" data-testid="channel-error">
              {c.lastError}
              {c.lastErrorAt ? <span className="text-faint"> · {timeAgo(c.lastErrorAt)}</span> : null}
            </p>
          ) : null}
          {c.kind === "EMAIL" && !c.verifiedAt ? (
            <form
              className="mt-2 flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void act(`verify:${c.id}`, async () => {
                  await api(`/api/channels/${c.id}/verify`, { method: "POST", json: { code } });
                  setCode("");
                  return "Email address verified.";
                });
              }}
            >
              <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit code" inputMode="numeric" className="h-7 w-32 text-xs" aria-label="Verification code" />
              <Button size="sm" variant="secondary" type="submit" disabled={code.length !== 6 || busy !== null}>
                Verify
              </Button>
              <span className="text-[11px] text-faint">{c.verificationPending ? "Code sent. Use “Send test” to resend." : "Use “Send test” to send a code."}</span>
            </form>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <Select
            value={c.minSeverity}
            aria-label="Minimum severity"
            className="h-7 text-xs"
            onChange={(e) => void act(`sev:${c.id}`, async () => void (await patch({ minSeverity: e.target.value })))}
          >
            <option value="info">All severities</option>
            <option value="notable">Notable and high</option>
            <option value="high">High only</option>
          </Select>
          <Button
            size="sm"
            variant="outline"
            disabled={busy !== null || !c.enabled}
            onClick={() =>
              void act(`test:${c.id}`, async () => {
                const r = await api<{ sent: boolean }>(`/api/channels/${c.id}/test`, { method: "POST" });
                return r.sent ? `Test message sent to ${c.name}.` : `Verification code sent to ${c.target}.`;
              })
            }
          >
            <Send /> {busy === `test:${c.id}` ? "Sending…" : "Send test"}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void act(`toggle:${c.id}`, async () => void (await patch({ enabled: !c.enabled })))}>
            {c.enabled ? "Pause" : "Resume"}
          </Button>
          {c.kind === "WEBHOOK" ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy !== null}
              onClick={() => {
                if (!confirm("Rotate the signing secret? The old secret stops working immediately.")) return;
                void act(`rotate:${c.id}`, async () => {
                  const r = await patch({ rotateSecret: true });
                  if (r.secret) onSecret(r.secret);
                });
              }}
            >
              Rotate secret
            </Button>
          ) : null}
          <Button
            size="icon"
            variant="ghost"
            aria-label={`Delete ${c.name}`}
            disabled={busy !== null}
            onClick={() => {
              if (!confirm(`Delete channel “${c.name}”? Pending deliveries are discarded.`)) return;
              void act(`del:${c.id}`, async () => void (await api(`/api/channels/${c.id}`, { method: "DELETE" })));
            }}
          >
            <Trash2 />
          </Button>
        </div>
      </div>
    </li>
  );
}

function AddChannel({ status, onCancel, onCreated }: { status: ChannelsData["status"]; onCancel: () => void; onCreated: (r: { name: string; secret: string | null; note: string | null }) => void }) {
  const [kind, setKind] = useState<Kind>("WEBHOOK");
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [minSeverity, setMinSeverity] = useState<Severity>("info");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ id: string; secret: string | null; verification: { sent: boolean; error?: string } | null }>("/api/channels", { method: "POST", json: { kind, name: name || KIND_NAME[kind], target, minSeverity } });
      const note = r.verification ? (r.verification.sent ? `Verification code sent to ${target.trim()}. Enter it below to activate the channel.` : `Channel added, but the verification email was not sent: ${r.verification.error}`) : null;
      onCreated({ name: name || KIND_NAME[kind], secret: r.secret, note });
    } catch (err) {
      setError(err as ApiError);
    } finally {
      setBusy(false);
    }
  };
  const hint =
    kind === "WEBHOOK"
      ? `We POST JSON {alert, wallet, network, link} signed with HMAC-SHA256 (X-DNA-Signature). ${status.webhookHttpsOnly ? "HTTPS only. " : ""}Private and internal addresses are refused and redirects are not followed.`
      : kind === "TELEGRAM"
        ? status.telegram
          ? "Start a chat with this instance's bot (or add it to a group), then enter the chat id. Use “Send test” to confirm."
          : "Telegram delivery is not configured on this server (DNA_TELEGRAM_BOT_TOKEN). You can add the channel now; nothing is sent until it is configured."
        : status.email
          ? "A 6-digit code is sent to confirm the address before any alert is delivered."
          : "Email delivery is not configured on this server (RESEND_API_KEY, DNA_EMAIL_FROM). Nothing will be sent until it is.";
  return (
    <form onSubmit={submit} className="space-y-3 border-b border-line px-4 py-3" data-testid="add-channel">
      <Segmented value={kind} onChange={(k) => { setKind(k); setTarget(""); }} size="sm" options={(Object.keys(KIND_NAME) as Kind[]).map((k) => ({ value: k, label: KIND_NAME[k] }))} />
      <div className="grid gap-2 sm:grid-cols-[180px_1fr_170px]">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (optional)" maxLength={60} aria-label="Channel name" />
        <Input value={target} onChange={(e) => setTarget(e.target.value)} placeholder={PLACEHOLDER[kind]} required aria-label={kind === "WEBHOOK" ? "Webhook URL" : kind === "TELEGRAM" ? "Telegram chat id" : "Email address"} type={kind === "EMAIL" ? "email" : "text"} />
        <Select value={minSeverity} onChange={(e) => setMinSeverity(e.target.value as Severity)} aria-label="Minimum severity">
          <option value="info">All severities</option>
          <option value="notable">Notable and high</option>
          <option value="high">High only</option>
        </Select>
      </div>
      <p className="text-[11.5px] text-muted">{hint}</p>
      <ErrorNote error={error} />
      <div className="flex gap-2">
        <Button size="sm" variant="primary" type="submit" disabled={busy || !target.trim()}>
          {busy ? "Adding…" : "Add channel"}
        </Button>
        <Button size="sm" variant="ghost" type="button" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
