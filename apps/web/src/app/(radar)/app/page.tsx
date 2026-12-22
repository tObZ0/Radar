"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client/api";
import { PageHeader } from "@/components/radar/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AddressForm } from "@/components/radar/address-form";
import { LatestPoolEvents, NetworkStatus } from "@/components/radar/live-preview";
import { useNetwork } from "@/components/radar/network";
import { useSession } from "@/components/radar/providers";
import { useWatchlists } from "@/components/radar/watch-button";
import { Address, ChainBadge } from "@/components/radar/address";
import { EmptyState, LoadingRows } from "@/components/radar/states";
import { timeAgo } from "@/lib/utils";

export default function Dashboard() {
  const router = useRouter();
  const { chain } = useNetwork();
  const { data: session } = useSession();
  const lists = useWatchlists();
  const alerts = useQuery({ queryKey: ["alerts", "history", "dash"], queryFn: async () => (await api.get<{ id: string; title: string; triggeredAt: string; rule: { chainId: number; name: string } }[]>("/api/alerts/history?limit=6")).data, enabled: !!session });
  const items = lists.data?.flatMap((l) => l.items).slice(0, 8) ?? [];
  return (
    <>
      <PageHeader
        eyebrow="Intelligence dashboard"
        title={
          <span className="flex items-center gap-3">
            {chain.name}
            {chain.testnet && <Badge tone="warn">testnet</Badge>}
          </span>
        }
        description={chain.notes?.[0] ?? "Choose a network in the header to change the dashboard scope."}
      />
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Token scan</CardTitle>
              <CardDescription>Contract metadata, pricing, holders, risk.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <AddressForm cta="Scan token" placeholder="0x… token" onSubmit={(c, a) => router.push(`/app/token/${c}/${a}`)} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Wallet scan</CardTitle>
              <CardDescription>Balances, history, counterparties.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <AddressForm cta="Scan wallet" placeholder="0x… wallet" onSubmit={(c, a) => router.push(`/app/wallet/${c}/${a}`)} />
          </CardContent>
        </Card>
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card className="min-w-0">
          <CardHeader>
            <div>
              <CardTitle>Latest indexed liquidity events · {chain.shortName}</CardTitle>
              <CardDescription>{chain.features.dex ? "From the RADAR worker. Refreshes every 20s." : `No verified DEX deployments are configured for ${chain.name} yet, so no pool events are indexed.`}</CardDescription>
            </div>
            <Link href={`/app/liquidity?chain=${chain.slug}`} className="text-xs text-primary hover:underline">
              All events →
            </Link>
          </CardHeader>
          <LatestPoolEvents limit={12} chain={chain.slug} />
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Network status</CardTitle>
            </CardHeader>
            <NetworkStatus compact />
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Watchlist</CardTitle>
              <Link href="/app/watchlist" className="text-xs text-primary hover:underline">
                Manage →
              </Link>
            </CardHeader>
            {!session ? (
              <EmptyState title="Sign in to see your watchlist" />
            ) : lists.isLoading ? (
              <LoadingRows rows={3} />
            ) : !items.length ? (
              <EmptyState title="Nothing watched yet" />
            ) : (
              <ul className="divide-y divide-border text-sm">
                {items.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-2 px-4 py-2">
                    <span className="flex items-center gap-2">
                      <Badge>{i.kind.toLowerCase()}</Badge>
                      <Address address={i.address} chain={i.chainId} label={i.label} kind={i.kind === "TOKEN" ? "token" : i.kind === "POOL" ? "pool" : i.kind === "DEPLOYER" ? "deployer" : "wallet"} />
                    </span>
                    <ChainBadge chain={i.chainId} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Recent alerts</CardTitle>
              <Link href="/app/alerts" className="text-xs text-primary hover:underline">
                Alerts →
              </Link>
            </CardHeader>
            {!session ? (
              <EmptyState title="Sign in to use alerts" />
            ) : alerts.isLoading ? (
              <LoadingRows rows={3} />
            ) : !alerts.data?.length ? (
              <EmptyState title="No alerts fired yet" />
            ) : (
              <ul className="divide-y divide-border text-sm">
                {alerts.data.map((a) => (
                  <li key={a.id} className="px-4 py-2">
                    <div className="font-medium">{a.title}</div>
                    <div className="flex items-center gap-2 text-xs text-muted">
                      <ChainBadge chain={a.rule.chainId} /> {a.rule.name} · {timeAgo(a.triggeredAt)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
