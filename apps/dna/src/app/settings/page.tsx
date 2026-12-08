"use client";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, CreditCard, ExternalLink, Minus, ShieldCheck } from "lucide-react";
import { api, useApi, type ApiError } from "@/lib/client/api";
import type { NetworkInfo, WorkspaceInfo } from "@/lib/client/types";
import { PageHeader } from "@/components/shell/page-header";
import { NetworkTag } from "@/components/dna/bits";
import { AccountPanel } from "@/components/dna/account-panel";
import { Badge, Button, ErrorNote, Panel, PanelHeader, Skeleton, Table } from "@/components/ui/primitives";

const FEATURES: [string, string][] = [
  ["relationshipGraph", "Relationship graph"],
  ["earlyScanner", "Early-entry details for live wallets"],
  ["comparison", "Wallet comparison"],
  ["customAlerts", "Custom alert thresholds"],
  ["advancedBehavior", "All eight behaviour dimensions"],
  ["aiReports", "AI analyst explanations"],
  ["alertDelivery", "Telegram, email and multiple webhooks for live alerts"],
];

export default function SettingsPage() {
  const qc = useQueryClient();
  const { data: ws, isLoading } = useApi<WorkspaceInfo>(["workspace"], "/api/workspace");
  const { data: nets } = useApi<NetworkInfo[]>(["networks"], "/api/networks");
  if (isLoading || !ws) return <Skeleton className="h-80" />;
  const yes = (b: boolean) => (b ? <Check className="size-3.5 text-up" aria-label="yes" /> : <Minus className="size-3 text-faint" aria-label="no" />);
  return (
    <div className="space-y-4">
      <PageHeader title="Settings" subtitle="Account, plan, usage, data providers and privacy for this workspace." />
      <AccountPanel ws={ws} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel>
          <PanelHeader title="Plan & usage" right={<Badge tone={ws.plan === "PRO" ? "violet" : "neutral"}>{ws.plan === "PRO" ? "Pro" : "Free"}</Badge>} />
          <div className="space-y-3 p-4 text-xs">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <div className="label-caps">Live investigations today</div>
                <div className="num mt-1 text-[15px]">
                  {ws.usage.investigations}
                  {ws.limits.dailyInvestigations !== null ? ` / ${ws.limits.dailyInvestigations}` : ""}
                </div>
              </div>
              <div>
                <div className="label-caps">History depth</div>
                <div className="num mt-1 text-[15px]">{ws.limits.maxPages} pages</div>
              </div>
              <div>
                <div className="label-caps">Watchlist</div>
                <div className="num mt-1 text-[15px]">{ws.limits.watchlist} wallets</div>
              </div>
            </div>
            <Table>
              <tbody>
                {FEATURES.map(([k, v]) => (
                  <tr key={k}>
                    <td className="text-fg-2">{v}</td>
                    <td className="w-16">{yes(Boolean(ws.limits.features[k]))}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <p className="text-muted">Every Pro feature is unlocked on the Demo network for evaluation. Cached profiles and demo analyses never count toward the daily limit.</p>
            <Billing ws={ws} />
          </div>
        </Panel>
        <Panel>
          <PanelHeader title="System" subtitle="Server configuration (no secrets are shown)" />
          <div className="p-4">
            <Table>
              <tbody>
                {[
                  ["History provider mode", ws.system.historyProvider],
                  ["Alchemy key configured", yes(ws.system.alchemy)],
                  ["GoldRush key configured", yes(ws.system.goldrush)],
                  ["Moralis key configured", yes(ws.system.moralis)],
                  ["Etherscan key configured", yes(ws.system.etherscan)],
                  ["Price provider", ws.system.priceProvider],
                  ["DEX volume provider", ws.system.volumeProvider],
                  ["Analysis jobs", ws.system.jobMode === "queue" ? "BullMQ queue (worker)" : "inline (web process)"],
                  ["Watch interval", `${ws.system.watchIntervalMin} min`],
                  ["Demo network", yes(ws.system.demo)],
                  ["AI explanations", yes(ws.system.ai)],
                ].map(([k, v]) => (
                  <tr key={String(k)}>
                    <td className="text-muted">{k}</td>
                    <td className="text-right text-fg-2">{v}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </Panel>
      </div>
      <Panel>
        <PanelHeader title="Networks" subtitle="History and price coverage per network" />
        <Table>
          <thead>
            <tr>
              <th>Network</th>
              <th>Status</th>
              <th>History providers</th>
              <th>Prices</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {(nets ?? []).map((n) => (
              <tr key={n.slug}>
                <td>
                  <NetworkTag slug={n.slug} name={n.name} className="text-[12.5px]" />
                </td>
                <td>
                  <Badge tone={n.status === "live" ? "up" : n.status === "demo" ? "demo" : "neutral"}>{n.status === "unconfigured" ? "no provider" : n.status}</Badge>
                </td>
                <td className="text-muted">{n.historyProviders.join(", ") || "—"}</td>
                <td className="text-muted">{n.priceProvider ?? "—"}</td>
                <td className="max-w-md text-[11.5px] text-muted">{n.notes.join(" ")}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Panel>
      <Panel>
        <PanelHeader title={<span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-3.5 text-up" /> Privacy & security</span>} />
        <div className="grid gap-4 p-4 text-xs text-fg-2 md:grid-cols-2">
          <ul className="list-disc space-y-1 pl-4">
            <li>Wallet DNA only reads public blockchain data. It never asks for a wallet connection, signature, private key or seed phrase.</li>
            <li>Input that looks like a private key or seed phrase is rejected in your browser and is never sent to the server.</li>
            <li>Your workspace is a random, httpOnly cookie; only its SHA-256 hash is stored. Linking an email is optional and stores only the address.</li>
            <li>Sign-in links are single-use, expire after {ws.auth.ttlMin} minutes, and are stored only as hashes.</li>
            <li>Provider API keys live in server environment variables and never reach the browser.</li>
          </ul>
          <div>
            <p className="text-muted">Recent searches are stored for this workspace only ({ws.recent.length} saved).</p>
            <Button
              size="sm"
              variant="danger"
              className="mt-2"
              onClick={async () => {
                await api("/api/workspace", { method: "DELETE" });
                void qc.invalidateQueries({ queryKey: ["workspace"] });
              }}
            >
              Clear recent searches
            </Button>
          </div>
        </div>
      </Panel>
    </div>
  );
}

const STATUS: Record<string, { label: string; tone: "up" | "accent" | "warn" | "down" | "neutral" }> = {
  active: { label: "Active", tone: "up" },
  trialing: { label: "Trial", tone: "accent" },
  past_due: { label: "Payment failed", tone: "warn" },
  unpaid: { label: "Unpaid", tone: "down" },
  paused: { label: "Paused", tone: "neutral" },
  incomplete: { label: "Awaiting payment", tone: "warn" },
  incomplete_expired: { label: "Expired", tone: "neutral" },
  canceled: { label: "Canceled", tone: "neutral" },
};
const ENDED = new Set(["canceled", "incomplete_expired"]);
const fmtDate = (d: string) => new Date(d).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

/** Subscription status plus Upgrade (Stripe Checkout) or Manage billing (Stripe Billing Portal). */
function Billing({ ws }: { ws: WorkspaceInfo }) {
  const qc = useQueryClient();
  const [returned, setReturned] = useState<"success" | "cancel" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const sub = ws.billing.subscription;

  // Return from Checkout: show the outcome once and drop the query parameter.
  useEffect(() => {
    const url = new URL(window.location.href);
    const b = url.searchParams.get("billing");
    if (b === "success" || b === "cancel") {
      setReturned(b);
      url.searchParams.delete("billing");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
  }, []);

  // The plan changes when Stripe's webhook arrives, usually within seconds: refresh until it does.
  useEffect(() => {
    if (returned !== "success" || ws.plan === "PRO") return;
    let n = 0;
    const t = setInterval(() => {
      if (++n > 15) clearInterval(t);
      void qc.invalidateQueries({ queryKey: ["workspace"] });
    }, 2000);
    return () => clearInterval(t);
  }, [returned, ws.plan, qc]);

  const go = async (path: "/api/billing/checkout" | "/api/billing/portal") => {
    setBusy(true);
    setError(null);
    try {
      const { url } = await api<{ url: string }>(path, { method: "POST" });
      window.location.assign(url);
    } catch (e) {
      setError(e as ApiError);
      setBusy(false);
    }
  };

  const st = sub ? STATUS[sub.status] ?? { label: sub.status, tone: "neutral" as const } : null;
  const canUpgrade = ws.billing.configured && ws.plan !== "PRO" && (!sub || ENDED.has(sub.status));

  return (
    <div className="space-y-2">
      {returned === "success" ? (
        <div role="status" className="rounded-md border border-up/25 bg-up-soft px-3 py-2 text-up">
          {ws.plan === "PRO" ? "Payment received. Pro is active for this workspace." : "Checkout completed. Waiting for Stripe to confirm the subscription…"}
        </div>
      ) : returned === "cancel" ? (
        <div role="status" className="rounded-md border border-line bg-panel-2 px-3 py-2 text-muted">
          Checkout was canceled. You have not been charged.
        </div>
      ) : null}
      {sub && st ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line bg-panel-2 px-3 py-2">
          <span className="label-caps">Subscription</span>
          <Badge tone={st.tone}>{st.label}</Badge>
          {sub.currentPeriodEnd ? (
            <span className="text-muted">
              {ENDED.has(sub.status) ? "Ended" : sub.cancelAtPeriodEnd ? "Ends" : sub.status === "trialing" ? "Trial ends" : "Renews"} <span className="num text-fg-2">{fmtDate(sub.currentPeriodEnd)}</span>
            </span>
          ) : null}
          {sub.status === "past_due" || sub.status === "unpaid" ? <span className="text-warn">Update your payment method to keep Pro.</span> : null}
        </div>
      ) : null}
      {ws.billing.configured ? (
        <div className="flex flex-wrap items-center gap-2">
          {canUpgrade ? (
            <Button variant="primary" size="sm" disabled={busy} onClick={() => void go("/api/billing/checkout")}>
              <CreditCard /> Upgrade to Pro
            </Button>
          ) : null}
          {ws.billing.canManage ? (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => void go("/api/billing/portal")}>
              <ExternalLink /> Manage billing
            </Button>
          ) : null}
          <span className="text-[11.5px] text-faint">Payments are handled by Stripe. Card details never reach this server.</span>
        </div>
      ) : ws.plan !== "PRO" ? (
        <p className="rounded-md border border-line bg-panel-2 px-3 py-2 text-muted">
          Billing is not configured on this instance, so no payment flow is shown. The subscription model and plan enforcement are implemented; an operator can grant Pro by creating an active subscription row, or connect Stripe (see docs).
        </p>
      ) : null}
      <ErrorNote error={error} />
    </div>
  );
}
