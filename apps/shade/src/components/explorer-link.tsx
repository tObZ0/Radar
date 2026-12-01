"use client";

import { ExternalLink } from "lucide-react";
import { useChainId } from "wagmi";
import { networkByChainId, primaryNetwork } from "@/config";
import { cn } from "@/lib/cn";
import { shortHex } from "@/lib/format";

export function ExplorerLink({ address, tx, chainId, className, children }: { address?: string; tx?: string; chainId?: number; className?: string; children?: React.ReactNode }) {
  const active = useChainId();
  const net = networkByChainId(chainId ?? active) ?? primaryNetwork;
  const value = (tx ?? address)!;
  const label = children ?? shortHex(value, 8, 6);
  if (!net.explorerUrl) return <span className={cn("font-mono", className)}>{label}</span>;
  return (
    <a
      href={`${net.explorerUrl}/${tx ? "tx" : "address"}/${value}`}
      target="_blank"
      rel="noreferrer noopener"
      className={cn("inline-flex items-center gap-1 font-mono text-mist transition hover:text-bone", className)}
    >
      {label}
      <ExternalLink className="size-3 shrink-0" />
    </a>
  );
}
