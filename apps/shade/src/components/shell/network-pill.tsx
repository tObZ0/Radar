"use client";

import { useChainId } from "wagmi";
import { networkByChainId, primaryNetwork } from "@/config";
import { useProtocolStatus } from "@/hooks/use-protocol-status";
import { cn } from "@/lib/cn";

/** Live network + protocol state. Green only when chain id and both contracts verify. */
export function NetworkPill({ className }: { className?: string }) {
  const chainId = useChainId();
  const network = networkByChainId(chainId) ?? primaryNetwork;
  const { data, isLoading } = useProtocolStatus(network);
  const state = isLoading ? "checking" : !data?.rpcOk ? "down" : data.canAnnounce ? "ready" : "limited";
  const label = { checking: "Checking", down: "RPC unavailable", ready: "Protocol verified", limited: "Announcer unavailable" }[state];
  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-3 py-1.5 font-mono text-[11px] text-silver shadow-[inset_0_0_0_1px_rgb(235_235_240/0.08)]",
        className,
      )}
      title={data?.rpcError ?? `${network.chain.name} · chain ${network.chain.id}`}
    >
      <span className="relative flex size-1.5">
        <span
          className={cn(
            "absolute inset-0 rounded-full",
            state === "ready" ? "bg-ok animate-ping opacity-40" : "",
          )}
        />
        <span className={cn("relative size-1.5 rounded-full", { checking: "bg-mist animate-pulse", down: "bg-bad", ready: "bg-ok", limited: "bg-warn" }[state])} />
      </span>
      <span>{network.chain.name}</span>
      <span className="hidden text-fog sm:inline">·</span>
      <span className="hidden sm:inline">{label}</span>
    </div>
  );
}
