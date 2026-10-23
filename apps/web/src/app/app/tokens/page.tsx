"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { AddressForm } from "@/components/radar/address-form";
import { PageHeader } from "@/components/radar/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Address, ChainBadge } from "@/components/radar/address";
import { EmptyState, ErrorState, LoadingRows } from "@/components/radar/states";
import { ChainSelect } from "@/components/radar/chain-select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { api, qs } from "@/lib/client/api";
import { fmtNum, timeAgo, units } from "@/lib/utils";

interface TokenRow {
  id: string;
  chainId: number;
  address: string;
  name: string | null;
  symbol: string | null;
  decimals: number;
  totalSupply: string;
  verified: boolean | null;
  firstSeenAt: string;
}

export default function TokensPage() {
  const router = useRouter();
  const [chain, setChain] = useState("");
  const [q, setQ] = useState("");
  const query = useInfiniteQuery({
    queryKey: ["tokens", chain, q],
    queryFn: async ({ pageParam }) => api.get<TokenRow[]>(`/api/tokens${qs({ chain, q, cursor: pageParam, limit: 25 })}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.meta?.cursor ?? undefined,
  });
  const rows = query.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <>
      <PageHeader eyebrow="Token Radar" title="Token explorer" description="Analyze any ERC-20 contract. Metadata is read from the contract; price, liquidity and holders are shown only where reliable sources exist." />
      <Card className="mb-6">
        <CardContent>
          <AddressForm testId="token-scan" cta="Analyze token" placeholder="0x… ERC-20 token contract" onSubmit={(c, a) => router.push(`/app/token/${c}/${a}`)} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex-col sm:flex-row">
          <div>
            <CardTitle>Known tokens</CardTitle>
            <CardDescription>Tokens discovered by the indexer from new pools, or previously analyzed.</CardDescription>
          </div>
          <div className="flex w-full gap-2 sm:w-auto">
            <ChainSelect value={chain} onChange={setChain} allowAll />
            <Input placeholder="Filter symbol/name" value={q} onChange={(e) => setQ(e.target.value)} className="sm:w-48" />
          </div>
        </CardHeader>
        {query.isLoading ? (
          <LoadingRows />
        ) : query.error ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} className="m-4" />
        ) : !rows.length ? (
          <EmptyState title="No tokens yet">Analyze a token above, or run the worker to discover tokens from new liquidity pools.</EmptyState>
        ) : (
          <>
            <Table>
              <THead>
                <tr>
                  <TH>Token</TH>
                  <TH>Network</TH>
                  <TH>Contract</TH>
                  <TH className="text-right">Total supply</TH>
                  <TH className="text-right">First seen</TH>
                </tr>
              </THead>
              <TBody>
                {rows.map((t) => (
                  <TR key={t.id} className="cursor-pointer" onClick={() => router.push(`/app/token/${t.chainId}/${t.address}`)}>
                    <TD>
                      <span className="font-medium">{t.symbol ?? "?"}</span> <span className="text-xs text-muted">{t.name}</span>
                    </TD>
                    <TD>
                      <ChainBadge chain={t.chainId} />
                    </TD>
                    <TD onClick={(e) => e.stopPropagation()}>
                      <Address address={t.address} chain={t.chainId} kind="token" />
                    </TD>
                    <TD className="num text-right">{fmtNum(units(t.totalSupply, t.decimals), 2)}</TD>
                    <TD className="text-right text-xs text-muted">{timeAgo(t.firstSeenAt)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            {query.hasNextPage && (
              <div className="border-t border-border p-3 text-center">
                <Button variant="secondary" size="sm" onClick={() => query.fetchNextPage()} disabled={query.isFetchingNextPage}>
                  {query.isFetchingNextPage ? "Loading…" : "Load more"}
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
    </>
  );
}
