"use client";
import { useState } from "react";
import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { getChain, parseAddress } from "@radar/chains";
import { api, qs } from "@/lib/client/api";
import { PageHeader } from "@/components/radar/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Address, ChainBadge, TxLink } from "@/components/radar/address";
import { ChainSelect } from "@/components/radar/chain-select";
import { EmptyState, ErrorState, LoadingRows } from "@/components/radar/states";
import { fmtDate, fmtNum, fmtUsd, timeAgo, units } from "@/lib/utils";

interface WhaleRow {
  kind: "swap" | "transfer" | "native";
  id: string;
  chainId: number;
  txHash: string;
  timestamp: string;
  usd: number | null;
  from: string | null;
  to: string | null;
  value?: string;
  token?: { address: string; symbol?: string | null; decimals?: number };
  pool?: { address: string; dexId: string; token0Meta: { symbol: string | null } | null; token1Meta: { symbol: string | null } | null };
}

export default function WhalesPage() {
  const [chain, setChain] = useState("");
  const [minUsd, setMinUsd] = useState("50000");
  const [kind, setKind] = useState("all");
  const [token, setToken] = useState("");
  const tokenOk = !token || !!parseAddress(token);
  const f = { chain, minUsd: minUsd || "0", kind, token: tokenOk && token ? token : undefined };
  const q = useInfiniteQuery({
    queryKey: ["whales", f],
    queryFn: ({ pageParam }) => api.get<WhaleRow[]>(`/api/whales${qs({ ...f, before: pageParam, limit: 50 })}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (l) => l.meta?.cursor ?? undefined,
    refetchInterval: 15_000,
  });
  const rows = q.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <>
      <PageHeader
        eyebrow="Whale Radar"
        title="Large transactions"
        description="Swaps, ERC-20 transfers and native transfers indexed by RADAR whose USD value — taken from a stablecoin or wrapped-native leg — meets your threshold. Updates every 15 seconds."
      />
      <div className="mb-4 flex flex-wrap items-end gap-2" data-testid="whale-filters">
        <ChainSelect value={chain} onChange={setChain} allowAll />
        <NativeSelect value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind">
          <option value="all">All movement types</option>
          <option value="swap">DEX swaps</option>
          <option value="transfer">Token transfers</option>
          <option value="native">Native transfers</option>
        </NativeSelect>
        <Input className="w-32" inputMode="numeric" value={minUsd} onChange={(e) => setMinUsd(e.target.value.replace(/[^\d]/g, ""))} aria-label="Minimum USD" placeholder="Min USD" />
        <Input className="w-72 font-mono" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Token address (optional)" aria-invalid={!tokenOk} aria-label="Token" />
      </div>
      <Card>
        {q.isLoading ? (
          <LoadingRows />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} className="m-4" />
        ) : !rows.length ? (
          <EmptyState title="No large movements indexed for these filters">
            Native-transfer scanning is opt-in per chain (NATIVE_SCAN_CHAINS). Token transfers are indexed for watched wallets and tokens. Movements without a reliable USD reference are not ranked.
          </EmptyState>
        ) : (
          <>
            <Table>
              <THead>
                <tr>
                  <TH>Type</TH>
                  <TH>Network</TH>
                  <TH>Asset</TH>
                  <TH className="text-right">USD value</TH>
                  <TH>From</TH>
                  <TH>To</TH>
                  <TH>Tx</TH>
                  <TH className="text-right">Age</TH>
                </tr>
              </THead>
              <TBody>
                {rows.map((r) => {
                  const c = getChain(r.chainId);
                  return (
                    <TR key={`${r.kind}-${r.id}`}>
                      <TD>
                        <Badge tone={r.kind === "swap" ? "info" : r.kind === "native" ? "warn" : "neutral"}>{r.kind}</Badge>
                      </TD>
                      <TD>
                        <ChainBadge chain={r.chainId} />
                      </TD>
                      <TD className="text-xs">
                        {r.kind === "swap" && r.pool ? (
                          <Link className="hover:text-primary" href={`/app/liquidity?chain=${c?.slug}&pool=${r.pool.address}`}>
                            {r.pool.token0Meta?.symbol}/{r.pool.token1Meta?.symbol} <span className="text-muted">· {r.pool.dexId}</span>
                          </Link>
                        ) : r.kind === "transfer" && r.token ? (
                          <Link className="hover:text-primary" href={`/app/token/${c?.slug}/${r.token.address}`}>
                            {fmtNum(units(r.value!, r.token.decimals ?? null), 2)} {r.token.symbol ?? "token"}
                          </Link>
                        ) : (
                          `${fmtNum(units(r.value!, c?.nativeCurrency.decimals ?? 18), 4)} ${c?.nativeCurrency.symbol}`
                        )}
                      </TD>
                      <TD className="num text-right font-medium">{fmtUsd(r.usd, { compact: true })}</TD>
                      <TD>
                        <Address address={r.from} chain={r.chainId} />
                      </TD>
                      <TD>
                        <Address address={r.to} chain={r.chainId} />
                      </TD>
                      <TD>
                        <TxLink hash={r.txHash} chain={r.chainId} />
                      </TD>
                      <TD className="text-right text-xs text-muted" title={fmtDate(r.timestamp)}>
                        {timeAgo(r.timestamp)}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
            {q.hasNextPage && (
              <div className="border-t border-border p-3 text-center">
                <Button size="sm" variant="secondary" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
                  Load more
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
    </>
  );
}
