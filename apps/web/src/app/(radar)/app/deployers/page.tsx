"use client";
import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client/api";
import { PageHeader } from "@/components/radar/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { AddressForm } from "@/components/radar/address-form";
import { Address, TxLink } from "@/components/radar/address";
import { EmptyState, ErrorState, LoadingRows, Stat } from "@/components/radar/states";
import { WatchButton } from "@/components/radar/watch-button";
import { fmtDate, timeAgo } from "@/lib/utils";

interface DeployerResp {
  provider: string;
  contracts: { address: string; txHash: string; blockNumber: number; timestamp: number; relation: "DIRECT" | "FACTORY_TRACE"; token: { name: string | null; symbol: string | null } | null; pools: { address: string; dexId: string }[] }[];
  totalFound: number;
  truncated: boolean;
  historyWindowComplete: boolean;
  tokenCount: number;
  repeatedSymbols: string[];
  self: { creator: string | null; creationTx: string | null; verified: boolean | null } | null;
}

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const chain = sp.get("chain") ?? "";
  const address = sp.get("address") ?? "";
  const q = useQuery({ queryKey: ["deployer", chain, address], queryFn: async () => (await api.get<DeployerResp>(`/api/deployers/${chain}/${address}`)).data, enabled: !!chain && !!address });
  return (
    <>
      <PageHeader eyebrow="Deployer Radar" title="Deployer investigation" description="Contracts created by an address. Direct creation transactions are verified relationships; contracts created inside factory calls are traced from explorer internal transactions and labelled separately." />
      <Card className="mb-5">
        <CardContent>
          <AddressForm testId="deployer-scan" cta="Investigate" placeholder="0x… deployer address" initialAddress={address} initialChain={chain || undefined} onSubmit={(c, a) => router.push(`/app/deployers?chain=${c}&address=${a}`)} />
        </CardContent>
      </Card>
      {!address ? (
        <Card>
          <EmptyState title="Enter a deployer address">Tip: open any token&apos;s contract panel and click its deployer.</EmptyState>
        </Card>
      ) : q.isLoading ? (
        <Card>
          <LoadingRows rows={6} />
        </Card>
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <>
          <Card className="mb-4">
            <CardContent className="grid grid-cols-2 gap-4 md:grid-cols-5">
              <Stat label="Contracts found">
                {q.data!.totalFound}
                {!q.data!.historyWindowComplete && "+"}
              </Stat>
              <Stat label="ERC-20 tokens">{q.data!.tokenCount}</Stat>
              <Stat label="Repeated symbols">{q.data!.repeatedSymbols.length ? q.data!.repeatedSymbols.join(", ") : "None"}</Stat>
              <Stat label="Source">{q.data!.provider}</Stat>
              <div className="flex items-end gap-2">
                <WatchButton kind="DEPLOYER" chain={chain} address={address} />
                <Button size="sm" variant="secondary" asChild>
                  <Link href={`/app/alerts?new=NEW_CONTRACT&chain=${chain}&target=${address}`}>Follow</Link>
                </Button>
              </div>
            </CardContent>
            {!q.data!.historyWindowComplete && <div className="border-t border-border px-4 py-2 text-xs text-muted">Only the most recent page of history was scanned; older deployments may exist.</div>}
            {q.data!.self && (
              <div className="border-t border-border px-4 py-2 text-xs text-muted">
                This address is itself a contract{q.data!.self.creator ? <> created by <Address address={q.data!.self.creator} chain={chain} kind="deployer" /></> : ""}.
              </div>
            )}
          </Card>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Deployment history</CardTitle>
                <CardDescription>{q.data!.truncated ? "Showing the 30 most recent." : ""}</CardDescription>
              </div>
            </CardHeader>
            {!q.data!.contracts.length ? (
              <EmptyState title="No contract creations found in the fetched history" />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>Contract</TH>
                    <TH>Relationship</TH>
                    <TH>Token</TH>
                    <TH>Related pools (indexed)</TH>
                    <TH>Creation tx</TH>
                    <TH className="text-right">Deployed</TH>
                  </tr>
                </THead>
                <TBody>
                  {q.data!.contracts.map((c) => (
                    <TR key={c.address}>
                      <TD>
                        <Address address={c.address} chain={chain} kind={c.token ? "token" : "contract"} />
                      </TD>
                      <TD>{c.relation === "DIRECT" ? <Badge tone="green">Direct (verified)</Badge> : <Badge tone="warn">Factory trace</Badge>}</TD>
                      <TD>{c.token ? <Link href={`/app/token/${chain}/${c.address}`} className="hover:text-primary">{c.token.symbol} <span className="text-xs text-muted">{c.token.name}</span></Link> : <span className="text-xs text-muted">Not ERC-20</span>}</TD>
                      <TD className="text-xs">{c.pools.length ? c.pools.map((p) => <Address key={p.address} address={p.address} chain={chain} kind="pool" className="mr-2" />) : <span className="text-muted">—</span>}</TD>
                      <TD>
                        <TxLink hash={c.txHash} chain={chain} />
                      </TD>
                      <TD className="text-right text-xs text-muted" title={fmtDate(c.timestamp)}>
                        {timeAgo(c.timestamp)}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </>
      )}
    </>
  );
}

export default function DeployersPage() {
  return (
    <Suspense fallback={<LoadingRows />}>
      <Inner />
    </Suspense>
  );
}
