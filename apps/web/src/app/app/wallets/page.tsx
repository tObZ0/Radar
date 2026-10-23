"use client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AddressForm } from "@/components/radar/address-form";
import { PageHeader } from "@/components/radar/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSession } from "@/components/radar/providers";
import { useWatchlists } from "@/components/radar/watch-button";
import { Address, ChainBadge } from "@/components/radar/address";
import { EmptyState, LoadingRows } from "@/components/radar/states";

export default function WalletsPage() {
  const router = useRouter();
  const { data: session } = useSession();
  const lists = useWatchlists();
  const wallets = lists.data?.flatMap((l) => l.items).filter((i) => i.kind === "WALLET") ?? [];
  return (
    <>
      <PageHeader eyebrow="Wallet Radar" title="Wallet explorer" description="Inspect any EVM address: live balances via RPC, history and counterparties via explorer APIs. PnL is only shown when cost-basis data exists." />
      <Card className="mb-6">
        <CardContent>
          <AddressForm testId="wallet-scan" cta="Analyze wallet" placeholder="0x… wallet address" onSubmit={(c, a) => router.push(`/app/wallet/${c}/${a}`)} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Watched wallets</CardTitle>
            <CardDescription>Wallets in your watchlists. The worker indexes their ERC-20 transfers for alerts and whale tracking.</CardDescription>
          </div>
        </CardHeader>
        {!session ? (
          <EmptyState title="Sign in to watch wallets">Connect your wallet and sign in to save wallets across sessions.</EmptyState>
        ) : lists.isLoading ? (
          <LoadingRows />
        ) : !wallets.length ? (
          <EmptyState title="No watched wallets">Open a wallet and press Watch.</EmptyState>
        ) : (
          <ul className="divide-y divide-border">
            {wallets.map((w) => (
              <li key={w.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="flex items-center gap-3">
                  <ChainBadge chain={w.chainId} />
                  <Address address={w.address} chain={w.chainId} label={w.label} />
                </span>
                <Link href={`/app/wallet/${w.chainId}/${w.address}`} className="text-xs text-primary hover:underline">
                  Open →
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
