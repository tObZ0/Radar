"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { getChain } from "@radar/chains";
import { api, qs } from "@/lib/client/api";
import { PageHeader } from "@/components/radar/page-header";
import { Card, CardDescription, CardHeader } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Address, ChainBadge, TxLink } from "@/components/radar/address";
import { ChainSelect } from "@/components/radar/chain-select";
import { EmptyState, ErrorState, LoadingRows } from "@/components/radar/states";
import { fmtNum, fmtUsd, timeAgo, units } from "@/lib/utils";

type View = "new-pools" | "new-tokens" | "active" | "volume" | "liquidity-change" | "transfers";
interface PoolLite {
  id: string;
  chainId: number;
  address: string;
  dexId: string;
  createdAt?: string | null;
  createdTx?: string | null;
  token0: string;
  token1: string;
  token0Meta: { symbol: string | null } | null;
  token1Meta: { symbol: string | null } | null;
}
type Row = Record<string, unknown>;

const views: { id: View; label: string }[] = [
  { id: "new-pools", label: "New pools" },
  { id: "new-tokens", label: "New tokens" },
  { id: "active", label: "Most active" },
  { id: "volume", label: "Volume" },
  { id: "liquidity-change", label: "Liquidity change" },
  { id: "transfers", label: "Transfer activity" },
];

export default function DiscoverPage() {
  const [view, setView] = useState<View>("new-pools");
  const [chain, setChain] = useState("");
  const [hours, setHours] = useState("24");
  const [minVol, setMinVol] = useState("");
  const [verified, setVerified] = useState("any");
  const q = useQuery({
    queryKey: ["discover", view, chain, hours, minVol, verified],
    queryFn: async () => (await api.get<{ view: View; metric: string; rows: Row[] }>(`/api/discover${qs({ view, chain, hours, minVolumeUsd: minVol, verified })}`)).data,
    refetchInterval: 30_000,
  });
  return (
    <>
      <PageHeader eyebrow="Discovery" title="Token discovery" description="Rankings computed only from RADAR's indexed measurements in the selected window. Each ranking shows the value it is ordered by." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Tabs value={view} onValueChange={(v) => setView(v as View)}>
          <TabsList className="flex-wrap">
            {views.map((v) => (
              <TabsTrigger key={v.id} value={v.id}>
                {v.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      <div className="mb-4 flex flex-wrap gap-2" data-testid="discover-filters">
        <ChainSelect value={chain} onChange={setChain} allowAll />
        <NativeSelect value={hours} onChange={(e) => setHours(e.target.value)} aria-label="Age window">
          <option value="1">Last 1h</option>
          <option value="6">Last 6h</option>
          <option value="24">Last 24h</option>
          <option value="168">Last 7d</option>
          <option value="720">Last 30d</option>
        </NativeSelect>
        {["active", "volume", "liquidity-change"].includes(view) && <Input className="w-36" placeholder="Min volume USD" value={minVol} onChange={(e) => setMinVol(e.target.value.replace(/[^\d]/g, ""))} aria-label="Minimum volume" />}
        {view === "new-tokens" && (
          <NativeSelect value={verified} onChange={(e) => setVerified(e.target.value)} aria-label="Verification">
            <option value="any">Any verification</option>
            <option value="yes">Verified only</option>
            <option value="no">Unverified only</option>
          </NativeSelect>
        )}
      </div>
      <Card>
        {q.data && (
          <CardHeader>
            <CardDescription>Ranked by: {q.data.metric}</CardDescription>
          </CardHeader>
        )}
        {q.isLoading ? (
          <LoadingRows />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} className="m-4" />
        ) : !q.data!.rows.length ? (
          <EmptyState title="Nothing measured in this window">The worker populates discovery as it indexes new pools and events.</EmptyState>
        ) : (
          <Rows view={q.data!.view} rows={q.data!.rows} />
        )}
      </Card>
    </>
  );
}

function Pair({ p }: { p: PoolLite }) {
  const slug = getChain(p.chainId)?.slug;
  return (
    <span className="flex flex-col">
      <span className="font-medium">
        <Link className="hover:text-primary" href={`/app/token/${slug}/${p.token0}`}>
          {p.token0Meta?.symbol ?? "?"}
        </Link>
        /
        <Link className="hover:text-primary" href={`/app/token/${slug}/${p.token1}`}>
          {p.token1Meta?.symbol ?? "?"}
        </Link>
        <span className="ml-1 text-xs text-muted">· {p.dexId}</span>
      </span>
      <Address address={p.address} chain={p.chainId} kind="pool" />
    </span>
  );
}

function Rows({ view, rows }: { view: View; rows: Row[] }) {
  if (view === "new-pools")
    return (
      <Table>
        <THead>
          <tr>
            <TH>Pool</TH>
            <TH>Network</TH>
            <TH>Creation tx</TH>
            <TH className="text-right">Created</TH>
          </tr>
        </THead>
        <TBody>
          {(rows as unknown as PoolLite[]).map((p) => (
            <TR key={p.id}>
              <TD>
                <Pair p={p} />
              </TD>
              <TD>
                <ChainBadge chain={p.chainId} />
              </TD>
              <TD>{p.createdTx ? <TxLink hash={p.createdTx} chain={p.chainId} /> : "—"}</TD>
              <TD className="text-right text-xs text-muted">{timeAgo(p.createdAt)}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
    );
  if (view === "new-tokens")
    return (
      <Table>
        <THead>
          <tr>
            <TH>Token</TH>
            <TH>Network</TH>
            <TH>Contract</TH>
            <TH className="text-right">Supply</TH>
            <TH className="text-right">First seen</TH>
          </tr>
        </THead>
        <TBody>
          {(rows as { id: string; chainId: number; address: string; symbol: string; name: string; decimals: number; totalSupply: string; firstSeenAt: string }[]).map((t) => (
            <TR key={t.id}>
              <TD>
                <Link className="font-medium hover:text-primary" href={`/app/token/${t.chainId}/${t.address}`}>
                  {t.symbol}
                </Link>{" "}
                <span className="text-xs text-muted">{t.name}</span>
              </TD>
              <TD>
                <ChainBadge chain={t.chainId} />
              </TD>
              <TD>
                <Address address={t.address} chain={t.chainId} kind="token" />
              </TD>
              <TD className="num text-right">{fmtNum(units(t.totalSupply, t.decimals), 2)}</TD>
              <TD className="text-right text-xs text-muted">{timeAgo(t.firstSeenAt)}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
    );
  if (view === "transfers")
    return (
      <Table>
        <THead>
          <tr>
            <TH>Token</TH>
            <TH>Network</TH>
            <TH className="text-right">Indexed transfers</TH>
            <TH className="text-right">Unique senders</TH>
          </tr>
        </THead>
        <TBody>
          {(rows as { chainId: number; token: string; transfers: string; senders: string; tokenMeta: { symbol: string } | null }[]).map((r) => (
            <TR key={`${r.chainId}${r.token}`}>
              <TD>
                <Address address={r.token} chain={r.chainId} kind="token" label={r.tokenMeta?.symbol} />
              </TD>
              <TD>
                <ChainBadge chain={r.chainId} />
              </TD>
              <TD className="num text-right">{Number(r.transfers).toLocaleString()}</TD>
              <TD className="num text-right">{Number(r.senders).toLocaleString()}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
    );
  return (
    <Table>
      <THead>
        <tr>
          <TH>Pool</TH>
          <TH>Network</TH>
          <TH className="text-right">Swaps</TH>
          <TH className="text-right">Volume (USD)</TH>
          <TH className="text-right">Net liquidity (USD)</TH>
          <TH className="text-right">Last activity</TH>
        </tr>
      </THead>
      <TBody>
        {(rows as { poolId: string; swaps: number; volumeUsd: number | null; netLiquidityUsd: number | null; lastAt: string; pool?: PoolLite }[]).map((r) => (
          <TR key={r.poolId}>
            <TD>{r.pool ? <Pair p={r.pool} /> : r.poolId}</TD>
            <TD>{r.pool && <ChainBadge chain={r.pool.chainId} />}</TD>
            <TD className="num text-right">{r.swaps.toLocaleString()}</TD>
            <TD className="num text-right">{r.volumeUsd != null ? fmtUsd(r.volumeUsd, { compact: true }) : <span className="text-xs text-muted">no USD leg</span>}</TD>
            <TD className={`num text-right ${r.netLiquidityUsd != null && r.netLiquidityUsd < 0 ? "text-danger" : ""}`}>{r.netLiquidityUsd != null ? fmtUsd(r.netLiquidityUsd, { compact: true }) : "—"}</TD>
            <TD className="text-right text-xs text-muted">{timeAgo(r.lastAt)}</TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}
