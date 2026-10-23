"use client";
import { use, useMemo, useState } from "react";
import Link from "next/link";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ExternalLink, RefreshCw } from "lucide-react";
import { getChain } from "@radar/chains";
import { api, qs, type Measured } from "@/lib/client/api";
import { PageHeader } from "@/components/radar/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Address, ChainBadge, CopyButton, TxLink } from "@/components/radar/address";
import { EmptyState, ErrorState, LoadingRows, MeasuredValue, Stat, Unavailable } from "@/components/radar/states";
import { WatchButton } from "@/components/radar/watch-button";
import { fmtDate, fmtNum, fmtUsd, shortAddr, timeAgo, units } from "@/lib/utils";

interface Tx {
  hash: string;
  blockNumber: number;
  timestamp: number;
  from: string;
  to: string | null;
  value: string;
  status: string;
  method?: string;
  createdContract?: string | null;
}
interface Transfer {
  hash: string;
  blockNumber: number;
  timestamp: number;
  logIndex?: number;
  token: string;
  tokenSymbol?: string;
  tokenDecimals?: number;
  from: string;
  to: string;
  value: string;
}
interface WalletData {
  chain: { id: number; slug: string; name: string; symbol: string };
  overview: { address: string; isContract: boolean; nativeBalance: string; nativeFormatted: number; nonce: number; blockNumber: string };
  nativeUsd: Measured<number>;
  nativeValueUsd: Measured<number>;
  balances: Measured<{ token: string; symbol?: string; name?: string; decimals?: number; balance: string; formatted: number | null }[]>;
  activity: Measured<{ provider: string; txs: Tx[]; transfers: Transfer[] }>;
  firstTx: Measured<{ hash: string; timestamp: number; exact: boolean }>;
  counterparties: { address: string; interactions: number; sent: number; received: number }[];
  largeNative: (Tx & { direction: string; amount: number; usd: number | null })[];
  pnl: Measured<number>;
}
interface NetRow {
  chainId: number;
  slug: string;
  name: string;
  ok: boolean;
  nonce?: number;
  balance?: string;
  symbol?: string;
  decimals?: number;
  error?: string;
}

export default function WalletPage({ params }: { params: Promise<{ chain: string; address: string }> }) {
  const { chain: chainParam, address } = use(params);
  const chain = getChain(chainParam);
  const lower = address.toLowerCase();
  const w = useQuery({ queryKey: ["wallet", chainParam, address], queryFn: async () => (await api.get<WalletData>(`/api/wallets/${chainParam}/${address}`)).data });
  const nets = useQuery({ queryKey: ["wallet-nets", address], queryFn: async () => (await api.get<NetRow[]>(`/api/wallets/${chainParam}/${address}/activity?type=networks`)).data });
  const [type, setType] = useState<"all" | "in" | "out" | "contract">("all");
  const [tokenFilter, setTokenFilter] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const range = { from: from ? Math.floor(new Date(from).getTime() / 1000) : undefined, to: to ? Math.floor(new Date(to).getTime() / 1000) + 86399 : undefined };

  const txs = useInfiniteQuery({
    queryKey: ["wallet-txs", chainParam, address, range.from, range.to],
    queryFn: ({ pageParam }) => api.get<{ items: Tx[]; nextCursor: string | null }>(`/api/wallets/${chainParam}/${address}/activity${qs({ type: "transactions", cursor: pageParam, ...range })}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (l) => l.data.nextCursor ?? undefined,
    enabled: w.isSuccess && w.data.activity.available,
  });
  const transfers = useInfiniteQuery({
    queryKey: ["wallet-transfers", chainParam, address, tokenFilter, range.from, range.to],
    queryFn: ({ pageParam }) => api.get<{ items: Transfer[]; nextCursor: string | null }>(`/api/wallets/${chainParam}/${address}/activity${qs({ type: "transfers", cursor: pageParam, token: /^0x[0-9a-fA-F]{40}$/.test(tokenFilter) ? tokenFilter : undefined, ...range })}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (l) => l.data.nextCursor ?? undefined,
    enabled: w.isSuccess && w.data.activity.available,
  });
  const txRows = useMemo(() => {
    const all = txs.data?.pages.flatMap((p) => p.data.items) ?? [];
    return all.filter((t) => (type === "in" ? t.to?.toLowerCase() === lower : type === "out" ? t.from.toLowerCase() === lower : type === "contract" ? !!t.createdContract : true));
  }, [txs.data, type, lower]);
  const trRows = useMemo(() => {
    const all = transfers.data?.pages.flatMap((p) => p.data.items) ?? [];
    const f = tokenFilter.trim().toLowerCase();
    return all.filter((t) => (type === "in" ? t.to.toLowerCase() === lower : type === "out" ? t.from.toLowerCase() === lower : true)).filter((t) => !f || /^0x/.test(f) || t.tokenSymbol?.toLowerCase().includes(f));
  }, [transfers.data, type, lower, tokenFilter]);

  if (!chain) return <ErrorState error={{ message: `Unsupported network "${chainParam}"`, code: "UNSUPPORTED_CHAIN" }} />;
  return (
    <>
      <PageHeader
        eyebrow="Wallet Radar"
        title={<span className="font-mono text-lg sm:text-xl">{shortAddr(address, 8)}</span>}
        description={
          <span className="flex flex-wrap items-center gap-3">
            <ChainBadge chain={chain.slug} />
            <span className="inline-flex items-center gap-1 font-mono text-xs">
              {address} <CopyButton value={address} />
            </span>
            <a href={`${chain.explorerUrl}/address/${address}`} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
              Explorer <ExternalLink className="size-3" />
            </a>
            {w.data?.overview.isContract && <Badge tone="info">Contract</Badge>}
          </span>
        }
        actions={
          <>
            <WatchButton kind="WALLET" chain={chain.slug} address={address} />
            <Button size="sm" variant="secondary" asChild>
              <Link href={`/app/alerts?new=WALLET_TRANSFER&chain=${chain.slug}&target=${address}`}>Create alert</Link>
            </Button>
            <Button size="sm" variant="ghost" onClick={() => w.refetch()} aria-label="Refresh">
              <RefreshCw />
            </Button>
          </>
        }
      />
      {w.isLoading ? (
        <Card>
          <LoadingRows rows={6} />
        </Card>
      ) : w.error ? (
        <ErrorState error={w.error} onRetry={() => w.refetch()} />
      ) : (
        <WalletBody
          d={w.data!}
          nets={nets}
          filters={{ type, setType, tokenFilter, setTokenFilter, from, setFrom, to, setTo }}
          txRows={txRows}
          trRows={trRows}
          txs={txs}
          transfers={transfers}
        />
      )}
    </>
  );
}

function WalletBody({
  d,
  nets,
  filters,
  txRows,
  trRows,
  txs,
  transfers,
}: {
  d: WalletData;
  nets: { data?: NetRow[]; isLoading: boolean; error: unknown };
  filters: { type: string; setType: (t: "all" | "in" | "out" | "contract") => void; tokenFilter: string; setTokenFilter: (s: string) => void; from: string; setFrom: (s: string) => void; to: string; setTo: (s: string) => void };
  txRows: Tx[];
  trRows: Transfer[];
  txs: { isLoading: boolean; error: unknown; hasNextPage: boolean; fetchNextPage: () => void; isFetchingNextPage: boolean };
  transfers: { isLoading: boolean; error: unknown; hasNextPage: boolean; fetchNextPage: () => void; isFetchingNextPage: boolean };
}) {
  const slug = d.chain.slug;
  const self = d.overview.address.toLowerCase();
  return (
    <>
      <Card className="mb-4">
        <CardContent className="grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-6" data-testid="wallet-stats">
          <Stat label={`${d.chain.symbol} balance`}>{fmtNum(d.overview.nativeFormatted, 6)}</Stat>
          <Stat label="Native value">
            <MeasuredValue m={d.nativeValueUsd} render={(v) => fmtUsd(v)} />
          </Stat>
          <Stat label="Tokens held">{d.balances.available ? d.balances.value.length : <Unavailable reason={d.balances.reason} compact />}</Stat>
          <Stat label="Sent txs (nonce)">{d.overview.nonce.toLocaleString()}</Stat>
          <Stat label="First observed">
            {d.firstTx.available ? (
              <span title={d.firstTx.value.exact ? fmtDate(d.firstTx.value.timestamp) : "Oldest transaction in fetched window"}>
                {d.firstTx.value.exact ? "" : "≤ "}
                {timeAgo(d.firstTx.value.timestamp)}
              </span>
            ) : (
              <Unavailable reason={d.firstTx.reason} compact />
            )}
          </Stat>
          <Stat label="PnL">
            <MeasuredValue m={d.pnl} render={(v) => fmtUsd(v)} />
          </Stat>
        </CardContent>
        <div className="border-t border-border px-4 py-2 text-[11px] text-muted">
          Balances at block {Number(d.overview.blockNumber).toLocaleString()} via RPC · {d.activity.available ? `History via ${d.activity.value.provider}` : `History unavailable: ${d.activity.reason}`}
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0">
          <Tabs defaultValue="balances">
            <TabsList>
              <TabsTrigger value="balances">Balances</TabsTrigger>
              <TabsTrigger value="txs">Transactions</TabsTrigger>
              <TabsTrigger value="transfers">Token transfers</TabsTrigger>
              <TabsTrigger value="large">Large movements</TabsTrigger>
            </TabsList>
            <TabsContent value="balances">
              <Card>
                {!d.balances.available ? (
                  <CardContent>
                    <Unavailable reason={d.balances.reason || "Token balances require an explorer provider to discover held tokens."} />
                  </CardContent>
                ) : !d.balances.value.length ? (
                  <EmptyState title="No ERC-20 balances found">Only tokens seen in the most recent transfer history are checked.</EmptyState>
                ) : (
                  <Table>
                    <THead>
                      <tr>
                        <TH>Token</TH>
                        <TH>Contract</TH>
                        <TH className="text-right">Balance</TH>
                      </tr>
                    </THead>
                    <TBody>
                      {d.balances.value.map((b) => (
                        <TR key={b.token}>
                          <TD>
                            <Link href={`/app/token/${slug}/${b.token}`} className="font-medium hover:text-primary">
                              {b.symbol ?? "?"}
                            </Link>{" "}
                            <span className="text-xs text-muted">{b.name}</span>
                          </TD>
                          <TD>
                            <Address address={b.token} chain={slug} kind="token" />
                          </TD>
                          <TD className="num text-right">{b.formatted != null ? fmtNum(b.formatted, 6) : b.balance}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                )}
              </Card>
            </TabsContent>
            <TabsContent value="txs">
              <Filters f={filters} showToken={false} />
              <Card>
                <HistoryState q={txs} available={d.activity.available} reason={d.activity.available ? "" : d.activity.reason} empty={!txRows.length}>
                  <Table>
                    <THead>
                      <tr>
                        <TH>Tx</TH>
                        <TH>Age</TH>
                        <TH>Method</TH>
                        <TH>Direction</TH>
                        <TH>Counterparty</TH>
                        <TH className="text-right">Value ({d.chain.symbol})</TH>
                      </tr>
                    </THead>
                    <TBody>
                      {txRows.map((t) => {
                        const out = t.from.toLowerCase() === self;
                        return (
                          <TR key={t.hash}>
                            <TD>
                              <TxLink hash={t.hash} chain={slug} />
                              {t.status === "failed" && (
                                <Badge tone="danger" className="ml-1">
                                  failed
                                </Badge>
                              )}
                            </TD>
                            <TD className="text-xs text-muted" title={fmtDate(t.timestamp)}>
                              {timeAgo(t.timestamp)}
                            </TD>
                            <TD className="font-mono text-xs">{t.createdContract ? "create" : (t.method ?? "—")}</TD>
                            <TD>{out ? <Badge tone="warn">out</Badge> : <Badge tone="green">in</Badge>}</TD>
                            <TD>{t.createdContract ? <Address address={t.createdContract} chain={slug} kind="contract" /> : <Address address={out ? t.to : t.from} chain={slug} />}</TD>
                            <TD className="num text-right">{fmtNum(units(t.value, 18), 6)}</TD>
                          </TR>
                        );
                      })}
                    </TBody>
                  </Table>
                </HistoryState>
              </Card>
            </TabsContent>
            <TabsContent value="transfers">
              <Filters f={filters} showToken />
              <Card>
                <HistoryState q={transfers} available={d.activity.available} reason={d.activity.available ? "" : d.activity.reason} empty={!trRows.length}>
                  <Table>
                    <THead>
                      <tr>
                        <TH>Tx</TH>
                        <TH>Age</TH>
                        <TH>Token</TH>
                        <TH>Direction</TH>
                        <TH>Counterparty</TH>
                        <TH className="text-right">Amount</TH>
                      </tr>
                    </THead>
                    <TBody>
                      {trRows.map((t) => {
                        const out = t.from.toLowerCase() === self;
                        return (
                          <TR key={`${t.hash}-${t.logIndex}-${t.token}`}>
                            <TD>
                              <TxLink hash={t.hash} chain={slug} />
                            </TD>
                            <TD className="text-xs text-muted">{timeAgo(t.timestamp)}</TD>
                            <TD>
                              <Link href={`/app/token/${slug}/${t.token}`} className="hover:text-primary">
                                {t.tokenSymbol ?? shortAddr(t.token)}
                              </Link>
                            </TD>
                            <TD>{out ? <Badge tone="warn">out</Badge> : <Badge tone="green">in</Badge>}</TD>
                            <TD>
                              <Address address={out ? t.to : t.from} chain={slug} />
                            </TD>
                            <TD className="num text-right">{fmtNum(units(t.value, t.tokenDecimals ?? null), 4)}</TD>
                          </TR>
                        );
                      })}
                    </TBody>
                  </Table>
                </HistoryState>
              </Card>
            </TabsContent>
            <TabsContent value="large">
              <Card>
                <CardHeader>
                  <CardDescription>Largest native-asset transfers within the fetched history window.</CardDescription>
                </CardHeader>
                {!d.largeNative.length ? (
                  <EmptyState title="No native transfers in window" />
                ) : (
                  <Table>
                    <THead>
                      <tr>
                        <TH>Tx</TH>
                        <TH>Direction</TH>
                        <TH>Counterparty</TH>
                        <TH className="text-right">Amount</TH>
                        <TH className="text-right">USD (current price)</TH>
                      </tr>
                    </THead>
                    <TBody>
                      {d.largeNative.map((t) => (
                        <TR key={t.hash}>
                          <TD>
                            <TxLink hash={t.hash} chain={slug} />
                          </TD>
                          <TD>{t.direction === "out" ? <Badge tone="warn">out</Badge> : <Badge tone="green">in</Badge>}</TD>
                          <TD>
                            <Address address={t.direction === "out" ? t.to : t.from} chain={slug} />
                          </TD>
                          <TD className="num text-right">
                            {fmtNum(t.amount, 4)} {d.chain.symbol}
                          </TD>
                          <TD className="num text-right text-muted">{t.usd != null ? fmtUsd(t.usd, { compact: true }) : "—"}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                )}
              </Card>
            </TabsContent>
          </Tabs>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Networks</CardTitle>
                <CardDescription>Nonce and native balance on every supported chain (RPC).</CardDescription>
              </div>
            </CardHeader>
            {nets.isLoading ? (
              <LoadingRows rows={4} />
            ) : nets.error ? (
              <ErrorState error={nets.error} className="m-4" />
            ) : (
              <ul className="divide-y divide-border text-sm" data-testid="wallet-networks">
                {nets.data!.map((n) => (
                  <li key={n.slug} className="flex items-center justify-between gap-2 px-4 py-2">
                    <Link href={`/app/wallet/${n.slug}/${d.overview.address}`} className="hover:text-primary">
                      <ChainBadge chain={n.slug} />
                    </Link>
                    {n.ok ? (
                      <span className="num text-xs text-muted">
                        {n.nonce! > 0 ? <span className="mr-2 text-ok">active</span> : null}
                        {fmtNum(units(n.balance!, n.decimals!), 4)} {n.symbol} · nonce {n.nonce}
                      </span>
                    ) : (
                      <span className="text-xs text-danger" title={n.error}>
                        RPC unavailable
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Top counterparties</CardTitle>
                <CardDescription>Within the fetched history window.</CardDescription>
              </div>
            </CardHeader>
            {!d.counterparties.length ? (
              <EmptyState title="No counterparties in window" />
            ) : (
              <ul className="divide-y divide-border text-sm">
                {d.counterparties.map((c) => (
                  <li key={c.address} className="flex items-center justify-between gap-2 px-4 py-2">
                    <Address address={c.address} chain={slug} />
                    <span className="num text-xs text-muted">
                      {c.interactions} ({c.sent}↑ {c.received}↓)
                    </span>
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

function Filters({ f, showToken }: { f: { type: string; setType: (t: "all" | "in" | "out" | "contract") => void; tokenFilter: string; setTokenFilter: (s: string) => void; from: string; setFrom: (s: string) => void; to: string; setTo: (s: string) => void }; showToken: boolean }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2" data-testid="wallet-filters">
      <NativeSelect value={f.type} onChange={(e) => f.setType(e.target.value as "all")} aria-label="Type">
        <option value="all">All directions</option>
        <option value="in">Incoming</option>
        <option value="out">Outgoing</option>
        {!showToken && <option value="contract">Contract creations</option>}
      </NativeSelect>
      {showToken && <Input className="w-56" placeholder="Token symbol or 0x address" value={f.tokenFilter} onChange={(e) => f.setTokenFilter(e.target.value)} aria-label="Token filter" />}
      <Input type="date" className="w-40" value={f.from} onChange={(e) => f.setFrom(e.target.value)} aria-label="From date" />
      <Input type="date" className="w-40" value={f.to} onChange={(e) => f.setTo(e.target.value)} aria-label="To date" />
    </div>
  );
}

function HistoryState({ q, available, reason, empty, children }: { q: { isLoading: boolean; error: unknown; hasNextPage: boolean; fetchNextPage: () => void; isFetchingNextPage: boolean }; available: boolean; reason: string; empty: boolean; children: React.ReactNode }) {
  if (!available)
    return (
      <CardContent>
        <Unavailable reason={reason} />
      </CardContent>
    );
  if (q.isLoading) return <LoadingRows />;
  if (q.error) return <ErrorState error={q.error} className="m-4" />;
  return (
    <>
      {empty ? <EmptyState title="Nothing matches these filters" /> : children}
      {q.hasNextPage && (
        <div className="border-t border-border p-3 text-center">
          <Button size="sm" variant="secondary" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
            {q.isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        </div>
      )}
    </>
  );
}
