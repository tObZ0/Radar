"use client";

import { ExternalLink } from "lucide-react";
import { primaryNetwork } from "@/config";
import { useProtocolStatus } from "@/hooks/use-protocol-status";
import type { ContractStatus } from "@/lib/protocol-status";
import { Badge, Skeleton } from "@/components/ui/states";
import { shortHex } from "@/lib/format";

const tone = (s?: ContractStatus) => (!s ? "neutral" : s.status === "verified" ? "ok" : s.status === "unconfigured" ? "neutral" : "warn");
const text = (s?: ContractStatus) =>
  !s ? "checking" : ({ verified: "bytecode verified", missing: "not deployed", mismatch: "unexpected code", unconfigured: "not configured", error: "unavailable" } as const)[s.status];

export function LiveProtocol() {
  const net = primaryNetwork;
  const { data, isLoading } = useProtocolStatus(net);
  const rows = [
    { name: "ERC-5564 Announcer", c: net.announcer, s: data?.announcer },
    { name: "ERC-6538 Registry", c: net.registry, s: data?.registry },
  ];
  return (
    <div className="surface-raised overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-6 py-4">
        <div>
          <div className="eyebrow">Live from {net.chain.name}</div>
          <div className="mt-1 font-mono text-xs text-silver">chain {net.chain.id}</div>
        </div>
        {isLoading ? <Skeleton className="h-5 w-28" /> : <span className="font-mono text-xs text-mist tabular">block {data?.headBlock?.toLocaleString("en-US") ?? "—"}</span>}
      </div>
      {rows.map((r) => (
        <div key={r.name} className="flex items-center justify-between gap-4 border-b border-line px-6 py-4 last:border-b-0">
          <div className="min-w-0">
            <div className="text-sm text-bone">{r.name}</div>
            {r.c ? (
              <a href={`${net.explorerUrl}/address/${r.c.address}`} target="_blank" rel="noreferrer noopener" className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-mist hover:text-silver">
                {shortHex(r.c.address, 10, 6)} <ExternalLink className="size-3" />
              </a>
            ) : (
              <div className="mt-1 text-xs text-mist">—</div>
            )}
          </div>
          <Badge tone={tone(r.s)} dot>
            {text(r.s)}
          </Badge>
        </div>
      ))}
    </div>
  );
}
