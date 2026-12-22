"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getChain, parseAddress } from "@radar/chains";
import { api, qs } from "@/lib/client/api";
import { PageHeader } from "@/components/radar/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Address, ChainBadge, TxLink } from "@/components/radar/address";
import { ChainSelect } from "@/components/radar/chain-select";
import { EmptyState, ErrorState, LoadingRows, Stat } from "@/components/radar/states";
import { PoolEventTable, type PoolEventRow } from "@/components/radar/pool-event-table";
import { WatchButton } from "@/components/radar/watch-button";
import { fmtNum, timeAgo } from "@/lib/utils";

interface PoolRow {
  id: string;
  chainId: number;
  address: string;
  dexId: string;
  kind: string;
  fee: number | null;
  createdAt: string | null;
  createdTx: string | null;
  lastEventAt: string | null;
  _count?: { events: number };
  token0: string;
  token1: string;
  token0Meta: { symbol: string | null } | null;
  token1Meta: { symbol: string | null } | null;
}

function LiquidityInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const [chain, setChain] = useState(sp.get("chain") ?? "");
  const [token, setToken] = useState(sp.get("token") ?? "");
  const [type, setType] = useState(sp.get("type") ?? "");
  const [minUsd, setMinUsd] = useState("");
  const poolParam = sp.get("pool");
  const tokenValid = !token || !!parseAddress(token);
  const filter = { chain, token: tokenValid ? token : undefined, type, minUsd: minUsd || undefined, pool: poolParam ?? undefined };

  const events = useInfiniteQuery({
    queryKey: ["liq-events", filter],
    queryFn: ({ pageParam }) => api.get<PoolEventRow[]>(`/api/liquidity/events${qs({ ...filter, cursor: pageParam, limit: 50 })}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (l) => l.meta?.cursor ?? undefined,
    refetchInterval: 20_000,
  });
  const pools = useInfiniteQuery({
    queryKey: ["liq-pools", chain, filter.token],
    queryFn: ({ pageParam }) => api.get<PoolRow[]>(`/api/liquidity/pools${qs({ chain, token: filter.token, cursor: pageParam, limit: 50 })}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (l) => l.meta?.cursor ?? undefined,
  });
  const evRows = events.data?.pages.flatMap((p) => p.data) ?? [];
  const poolRows = pools.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <>
      <PageHeader eyebrow="Liquidity Radar" title="Liquidity monitoring" description="Pool creations, swaps, and liquidity additions/removals decoded from DEX event logs by the RADAR indexer. Each row links to its transaction." />
      {poolParam && <PoolDetail chainSlug={sp.get("chain") ?? ""} address={poolParam} onClose={() => router.push("/app/liquidity")} />}
      <div className="mb-4 flex flex-wrap items-end gap-2" data-testid="liquidity-filters">
        <ChainSelect value={chain} onChange={setChain} allowAll />
        <div>
          <Input placeholder="Token address (0x…)" value={token} onChange={(e) => setToken(e.target.value)} className="w-72 font-mono" aria-label="Token filter" aria-invalid={!tokenValid} />
          {!tokenValid && <p className="mt-1 text-xs text-danger">Invalid address</p>}
        </div>
        <NativeSelect value={type} onChange={(e) => setType(e.target.value)} aria-label="Event type">
          <option value="">All events</option>
          <option value="SWAP">Swaps</option>
          <option value="MINT">Liquidity added</option>
          <option value="BURN">Liquidity removed</option>
        </NativeSelect>
        <Input placeholder="Min USD" inputMode="numeric" value={minUsd} onChange={(e) => setMinUsd(e.target.value.replace(/[^\d.]/g, ""))} className="w-28" aria-label="Minimum USD" />
      </div>
      <Tabs defaultValue="events">
        <TabsList>
          <TabsTrigger value="events">Pool events</TabsTrigger>
          <TabsTrigger value="pools">Pools</TabsTrigger>
        </TabsList>
        <TabsContent value="events">
          <Card>
            {events.isLoading ? (
              <LoadingRows />
            ) : events.error ? (
              <ErrorState error={events.error} onRetry={() => events.refetch()} className="m-4" />
            ) : !evRows.length ? (
              <EmptyState title="No indexed events match">Events are ingested by the background worker for pools on configured DEXes. Start the worker (see DEPLOYMENT.md) to populate this view.</EmptyState>
            ) : (
              <>
                <PoolEventTable rows={evRows} />
                {events.hasNextPage && (
                  <div className="border-t border-border p-3 text-center">
                    <Button size="sm" variant="secondary" onClick={() => events.fetchNextPage()} disabled={events.isFetchingNextPage}>
                      Load more
                    </Button>
                  </div>
                )}
              </>
            )}
          </Card>
        </TabsContent>
        <TabsContent value="pools">
          <Card>
            {pools.isLoading ? (
              <LoadingRows />
            ) : pools.error ? (
              <ErrorState error={pools.error} className="m-4" />
            ) : !poolRows.length ? (
              <EmptyState title="No pools indexed yet" />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>Pair</TH>
                    <TH>Network</TH>
                    <TH>DEX</TH>
                    <TH>Pool</TH>
                    <TH>Created</TH>
                    <TH className="text-right">Indexed events</TH>
                    <TH className="text-right">Last activity</TH>
                  </tr>
                </THead>
                <TBody>
                  {poolRows.map((p) => (
                    <TR key={p.id} className="cursor-pointer" onClick={() => router.push(`/app/liquidity?chain=${getChain(p.chainId)?.slug}&pool=${p.address}`)}>
                      <TD className="font-medium">
                        {p.token0Meta?.symbol ?? "?"}/{p.token1Meta?.symbol ?? "?"}
                      </TD>
                      <TD>
                        <ChainBadge chain={p.chainId} />
                      </TD>
                      <TD className="text-xs">
                        {p.dexId}
                        {p.fee != null && <span className="text-muted"> · {p.fee / 10_000}%</span>}
                      </TD>
                      <TD onClick={(e) => e.stopPropagation()}>
                        <Address address={p.address} chain={p.chainId} kind="pool" />
                      </TD>
                      <TD className="text-xs" onClick={(e) => e.stopPropagation()}>
                        {p.createdTx ? <TxLink hash={p.createdTx} chain={p.chainId} /> : "—"} <span className="text-muted">{timeAgo(p.createdAt)}</span>
                      </TD>
                      <TD className="num text-right">{p._count?.events ?? 0}</TD>
                      <TD className="text-right text-xs text-muted">{timeAgo(p.lastEventAt)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </>
  );
}

interface PoolDetailData {
  chain: { slug: string; name: string };
  address: string;
  kind: string;
  factory: string | null;
  dex: { name: string } | null;
  token0: { address: string; symbol: string | null; decimals: number };
  token1: { address: string; symbol: string | null; decimals: number };
  reserves: { r0: number; r1: number } | null;
  v3: { liquidity: string; tick: number; fee: number } | null;
  spotPrice0In1: number | null;
  indexed: boolean;
  events: Omit<PoolEventRow, "pool">[];
}

function PoolDetail({ chainSlug, address, onClose }: { chainSlug: string; address: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ["pool", chainSlug, address], queryFn: async () => (await api.get<PoolDetailData>(`/api/liquidity/pools/${chainSlug}/${address}`)).data, enabled: !!chainSlug });
  return (
    <Card className="mb-5" data-testid="pool-detail">
      <CardHeader>
        <div>
          <CardTitle>{q.data ? `${q.data.token0.symbol}/${q.data.token1.symbol}` : "Pool"}</CardTitle>
          <CardDescription>
            <Address address={address} chain={chainSlug || 1} full />
          </CardDescription>
        </div>
        <div className="flex gap-2">
          {chainSlug && <WatchButton kind="POOL" chain={chainSlug} address={address} />}
          <Button size="sm" variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
      </CardHeader>
      {!chainSlug ? (
        <CardContent className="text-sm text-muted">Select a network to load this pool.</CardContent>
      ) : q.isLoading ? (
        <LoadingRows rows={3} />
      ) : q.error ? (
        <ErrorState error={q.error} className="m-4" />
      ) : (
        <>
          <CardContent className="grid grid-cols-2 gap-4 md:grid-cols-5">
            <Stat label="Model">{q.data!.kind === "uniswap-v2" ? "Constant product" : q.data!.kind === "uniswap-v3" ? "Concentrated" : "Unknown"}</Stat>
            <Stat label="DEX">{q.data!.dex ? <Badge tone="green">{q.data!.dex.name}</Badge> : <span className="text-sm text-muted">Unregistered factory</span>}</Stat>
            <Stat label={`${q.data!.token0.symbol} ${q.data!.kind === "uniswap-v3" ? "balance" : "reserve"}`}>{fmtNum(q.data!.reserves?.r0, 4)}</Stat>
            <Stat label={`${q.data!.token1.symbol} ${q.data!.kind === "uniswap-v3" ? "balance" : "reserve"}`}>{fmtNum(q.data!.reserves?.r1, 4)}</Stat>
            <Stat label="Spot price">{q.data!.spotPrice0In1 != null ? `${fmtNum(q.data!.spotPrice0In1, 8)} ${q.data!.token1.symbol}` : q.data!.v3 ? `tick ${q.data!.v3.tick}` : "—"}</Stat>
          </CardContent>
          {!q.data!.indexed && <div className="border-t border-border px-4 py-2 text-xs text-muted">This pool is not in RADAR&apos;s index yet; live state above is read directly from the contract.</div>}
          {q.data!.indexed && !q.data!.events.length && <div className="border-t border-border px-4 py-2 text-xs text-muted">Indexed, no events recorded yet.</div>}
          {!!q.data!.events.length && (
            <div className="border-t border-border">
              <PoolEventTable
                showChain={false}
                rows={q.data!.events.map((e) => ({ ...e, chainId: (e as { chainId: number }).chainId, pool: { address, dexId: q.data!.dex?.name ?? "", kind: q.data!.kind, token0: q.data!.token0.address, token1: q.data!.token1.address, token0Meta: q.data!.token0, token1Meta: q.data!.token1 } }))}
              />
            </div>
          )}
        </>
      )}
    </Card>
  );
}

export default function LiquidityPage() {
  return (
    <Suspense fallback={<LoadingRows />}>
      <LiquidityInner />
    </Suspense>
  );
}
