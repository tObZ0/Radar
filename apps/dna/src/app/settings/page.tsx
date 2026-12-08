"use client";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Minus, ShieldCheck } from "lucide-react";
import { api, useApi } from "@/lib/client/api";
import type { NetworkInfo, WorkspaceInfo } from "@/lib/client/types";
import { PageHeader } from "@/components/shell/page-header";
import { NetworkTag } from "@/components/dna/bits";
import { AccountPanel } from "@/components/dna/account-panel";
import { Badge, Button, Panel, PanelHeader, Skeleton, Table } from "@/components/ui/primitives";

const FEATURES: [string, string][] = [
  ["relationshipGraph", "Relationship graph"],
  ["earlyScanner", "Early-entry details for live wallets"],
  ["comparison", "Wallet comparison"],
  ["customAlerts", "Custom alert thresholds"],
  ["advancedBehavior", "All eight behaviour dimensions"],
  ["aiReports", "AI analyst explanations"],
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
            {ws.plan !== "PRO" ? (
              ws.billing.configured ? (
                <Button variant="primary" size="sm">Upgrade to Pro</Button>
              ) : (
                <p className="rounded-md border border-line bg-panel-2 px-3 py-2 text-muted">
                  Billing is not configured on this instance, so no payment flow is shown. The subscription model and plan enforcement are implemented; an operator can grant Pro by creating an active subscription row, or connect a billing provider (see docs).
                </p>
              )
            ) : null}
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
                  ["Etherscan key configured", yes(ws.system.etherscan)],
                  ["Price provider", ws.system.priceProvider],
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
