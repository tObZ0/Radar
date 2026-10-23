"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client/api";
import { cn, fmtUsd, timeAgo, units } from "@/lib/utils";
import { ChainBadge, TxLink } from "./address";
import { EmptyState, LoadingRows } from "./states";

interface NetworkRow {
  slug: string;
  name: string;
  testnet: boolean;
  color: string;
  health: { ok: boolean; latencyMs: number; blockNumber?: string; blockTimestamp?: number; error?: string } | null;
}

export function NetworkStatus({ compact }: { compact?: boolean }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["networks-health"],
    queryFn: async () => (await api.get<NetworkRow[]>("/api/networks?health=1")).data,
    refetchInterval: 30_000,
  });
  if (isLoading) return <LoadingRows rows={4} />;
  if (error) return <p className="p-4 text-sm text-danger">{(error as Error).message}</p>;
  return (
    <ul className={cn("divide-y divide-border", compact && "text-sm")} data-testid="network-status">
      {data!.map((n) => (
        <li key={n.slug} className="flex items-center justify-between gap-3 px-4 py-2.5">
          <ChainBadge chain={n.slug} />
          {n.health?.ok ? (
            <span className="num flex items-center gap-3 text-xs text-muted">
              <span className="font-mono text-fg">#{Number(n.health.blockNumber).toLocaleString()}</span>
              <span>{n.health.latencyMs}ms</span>
              <span className="size-1.5 rounded-full bg-ok" aria-label="online" />
            </span>
          ) : (
            <span className="flex items-center gap-2 text-xs text-danger" title={n.health?.error}>
              RPC unreachable <span className="size-1.5 rounded-full bg-danger" aria-label="offline" />
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

interface EventRow {
  id: string;
  chainId: number;
  type: "SWAP" | "MINT" | "BURN";
  txHash: string;
  timestamp: string;
  amountUsd: number | null;
  amount0: string;
  amount1: string;
  pool: { address: string; dexId: string; token0Meta: { symbol: string | null; decimals: number } | null; token1Meta: { symbol: string | null; decimals: number } | null };
}

export function LatestPoolEvents({ limit = 8, chain }: { limit?: number; chain?: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["latest-events", limit, chain],
    queryFn: async () => (await api.get<EventRow[]>(`/api/liquidity/events?limit=${limit}${chain ? `&chain=${chain}` : ""}`)).data,
    refetchInterval: 20_000,
  });
  if (isLoading) return <LoadingRows rows={4} />;
  if (error) return <p className="p-4 text-sm text-danger">{(error as Error).message}</p>;
  if (!data!.length)
    return (
      <EmptyState title="No indexed pool events yet">
        Events appear here once the RADAR worker has indexed DEX activity. Nothing is shown until real events are ingested.
      </EmptyState>
    );
  return (
    <ul className="divide-y divide-border">
      {data!.map((e) => {
        const s0 = e.pool.token0Meta?.symbol ?? "?";
        const s1 = e.pool.token1Meta?.symbol ?? "?";
        return (
          <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              <span className={cn("w-11 rounded px-1 text-center text-[10px] font-semibold", e.type === "SWAP" ? "bg-surface-2 text-fg" : e.type === "MINT" ? "bg-primary-soft text-ok" : "bg-danger/15 text-danger")}>{e.type}</span>
              <span className="truncate">
                {s0}/{s1}
              </span>
              <ChainBadge chain={e.chainId} />
            </span>
            <span className="num flex shrink-0 items-center gap-3 text-xs text-muted">
              <span className="text-fg">{e.amountUsd != null ? fmtUsd(e.amountUsd, { compact: true }) : `${Math.abs(units(e.amount0, e.pool.token0Meta?.decimals ?? null) ?? 0).toPrecision(4)} ${s0}`}</span>
              <span className="hidden sm:inline">{timeAgo(e.timestamp)}</span>
              <TxLink hash={e.txHash} chain={e.chainId} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
