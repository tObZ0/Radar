"use client";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDisconnect } from "wagmi";
import { api, ApiError } from "@/lib/client/api";
import { PageHeader } from "@/components/radar/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ChainSelect } from "@/components/radar/chain-select";
import { useNetwork } from "@/components/radar/network";
import { useTheme } from "@/components/radar/theme";
import { useSession } from "@/components/radar/providers";
import { RequireAuth } from "@/components/radar/require-auth";
import { ErrorState, LoadingRows } from "@/components/radar/states";
import { ChainBadge } from "@/components/radar/address";
import { fmtDate, timeAgo, shortAddr } from "@/lib/utils";

interface Me {
  address: string;
  createdAt: string;
  preferences: { inApp?: boolean; webhookUrl?: string; defaultChain?: string; theme?: "dark" | "light" | "system"; whaleMinUsd?: number };
  wallets: { address: string; lastSeenAt: string }[];
  sessions: { id: string; createdAt: string; expiresAt: string; userAgent: string | null; current: boolean }[];
}
interface Health {
  database: { ok: boolean; latencyMs: number; error?: string };
  rpc: { chainId: number; slug?: string; ok: boolean; latencyMs: number; blockNumber?: string; error?: string }[];
  explorer: { etherscanKeyConfigured: boolean };
  worker: { lastBeat: string; stale: boolean; info: { chains?: Record<string, { lastBlock?: string; lagBlocks?: number; lastError?: string }> } } | null;
  checkpoints: { chainId: number; stream: string; lastBlock: string; updatedAt: string; lastError: string | null }[];
}

const RADAR_TOKEN = process.env.NEXT_PUBLIC_RADAR_TOKEN_ADDRESS;

function Preferences() {
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: async () => (await api.get<Me>("/api/me")).data });
  const { setChain } = useNetwork();
  const { setTheme } = useTheme();
  const { disconnect } = useDisconnect();
  const [form, setForm] = useState<Me["preferences"]>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (me.data) setForm({ inApp: true, ...me.data.preferences });
  }, [me.data]);
  const save = useMutation({
    mutationFn: () => api.patch("/api/me", { ...form, whaleMinUsd: form.whaleMinUsd != null ? Number(form.whaleMinUsd) : undefined }),
    onSuccess: () => {
      setMsg({ ok: true, text: "Preferences saved." });
      if (form.defaultChain) setChain(form.defaultChain);
      if (form.theme) setTheme(form.theme);
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e) => setMsg({ ok: false, text: e instanceof ApiError ? e.message : String(e) }),
  });
  const signOut = useMutation({
    mutationFn: () => api.post("/api/auth/logout"),
    onSuccess: async () => {
      disconnect();
      await qc.invalidateQueries();
    },
  });
  if (me.isLoading) return <LoadingRows />;
  if (me.error) return <ErrorState error={me.error} />;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Preferences</CardTitle>
            <CardDescription>Saved to your account.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" data-testid="prefs-form" onSubmit={(e) => { e.preventDefault(); setMsg(null); save.mutate(); }}>
            <div className="space-y-1">
              <Label>Default network</Label>
              <ChainSelect value={form.defaultChain ?? ""} onChange={(v) => setForm({ ...form, defaultChain: v })} className="w-full" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="theme">Theme</Label>
              <NativeSelect id="theme" className="w-full" value={form.theme ?? "dark"} onChange={(e) => setForm({ ...form, theme: e.target.value as "dark" })}>
                <option value="dark">Dark</option>
                <option value="light">Light</option>
                <option value="system">System</option>
              </NativeSelect>
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="inapp">In-app notifications</Label>
              <Switch id="inapp" checked={form.inApp !== false} onCheckedChange={(v) => setForm({ ...form, inApp: v })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="webhook">Webhook URL (HTTPS, optional)</Label>
              <Input id="webhook" type="url" placeholder="https://…" value={form.webhookUrl ?? ""} onChange={(e) => setForm({ ...form, webhookUrl: e.target.value })} />
              <p className="text-[11px] text-muted">Alerts are POSTed as JSON. Delivery is marked successful only on a 2xx response; failed attempts are retried with backoff.</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="whale">Default whale threshold (USD)</Label>
              <Input id="whale" inputMode="numeric" value={form.whaleMinUsd ?? ""} onChange={(e) => setForm({ ...form, whaleMinUsd: e.target.value ? Number(e.target.value.replace(/\D/g, "")) : undefined })} />
            </div>
            {msg && <p className={`text-sm ${msg.ok ? "text-ok" : "text-danger"}`}>{msg.text}</p>}
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save preferences"}
            </Button>
          </form>
        </CardContent>
      </Card>
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Account</CardTitle>
              <CardDescription>Signed in with Ethereum as {shortAddr(me.data!.address, 6)}</CardDescription>
            </div>
            <Button size="sm" variant="danger" onClick={() => signOut.mutate()} data-testid="sign-out">
              Sign out
            </Button>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="text-xs text-muted">Member since {fmtDate(me.data!.createdAt)}</div>
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">Active sessions</div>
            <ul className="space-y-1 text-xs">
              {me.data!.sessions.map((s) => (
                <li key={s.id} className="flex justify-between gap-2">
                  <span className="truncate">
                    {s.current && <Badge tone="green" className="mr-1">this device</Badge>}
                    {s.userAgent?.slice(0, 60) ?? "Unknown client"}
                  </span>
                  <span className="shrink-0 text-muted">expires {timeAgo(s.expiresAt).replace(" ago", "")}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>$RADAR token</CardTitle>
              <CardDescription>Planned utility token on BNB Smart Chain via Flap.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="text-sm">
            {RADAR_TOKEN ? (
              <p>
                Configured token: <span className="font-mono">{RADAR_TOKEN}</span>. Holder-based tiers are not enabled yet; all features remain available.
              </p>
            ) : (
              <p className="text-muted">Not launched. No official token address exists. All RADAR features are available without a token. Potential future utilities: higher watchlist and alert quotas and advanced analytics.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function SystemStatus() {
  const h = useQuery({ queryKey: ["health"], queryFn: async () => (await api.get<Health>("/api/health")).data, refetchInterval: 30_000 });
  return (
    <Card id="status">
      <CardHeader>
        <div>
          <CardTitle>System status</CardTitle>
          <CardDescription>Live provider health: database, RPC endpoints, explorer configuration, and indexer.</CardDescription>
        </div>
      </CardHeader>
      {h.isLoading ? (
        <LoadingRows />
      ) : h.error ? (
        <ErrorState error={h.error} className="m-4" />
      ) : (
        <CardContent className="grid gap-4 text-sm md:grid-cols-3" data-testid="system-status">
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">Core</div>
            <Row k="Database">{h.data!.database.ok ? <Badge tone="green">ok · {h.data!.database.latencyMs}ms</Badge> : <Badge tone="danger">down</Badge>}</Row>
            <Row k="Etherscan API key">{h.data!.explorer.etherscanKeyConfigured ? <Badge tone="green">configured</Badge> : <Badge tone="warn">not set</Badge>}</Row>
            <Row k="Indexer worker">{!h.data!.worker ? <Badge tone="warn">never seen</Badge> : h.data!.worker.stale ? <Badge tone="danger">stale · {timeAgo(h.data!.worker.lastBeat)}</Badge> : <Badge tone="green">alive · {timeAgo(h.data!.worker.lastBeat)}</Badge>}</Row>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">RPC</div>
            {h.data!.rpc.map((r) => (
              <Row key={r.chainId} k={<ChainBadge chain={r.chainId} />}>
                {r.ok ? <span className="num text-xs text-muted">#{Number(r.blockNumber).toLocaleString()} · {r.latencyMs}ms</span> : <span className="text-xs text-danger" title={r.error}>unreachable</span>}
              </Row>
            ))}
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">Indexer checkpoints</div>
            {!h.data!.checkpoints.length && <p className="text-xs text-muted">No checkpoints yet — the worker has not indexed any chain.</p>}
            {h.data!.checkpoints.map((c) => (
              <Row key={`${c.chainId}${c.stream}`} k={<ChainBadge chain={c.chainId} />}>
                <span className="num text-xs text-muted" title={c.lastError ?? ""}>
                  #{Number(c.lastBlock).toLocaleString()} · {timeAgo(c.updatedAt)}
                  {c.lastError && <span className="ml-1 text-danger">!</span>}
                </span>
              </Row>
            ))}
          </div>
        </CardContent>
      )}
    </Card>
  );
}

function Row({ k, children }: { k: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-muted">{k}</span>
      {children}
    </div>
  );
}

export default function SettingsPage() {
  const { data: session } = useSession();
  return (
    <>
      <PageHeader eyebrow="Settings" title="Settings" description="Account preferences, notification channels and system status." />
      <div className="space-y-4">
        <RequireAuth feature="settings">{session && <Preferences />}</RequireAuth>
        <SystemStatus />
      </div>
    </>
  );
}
