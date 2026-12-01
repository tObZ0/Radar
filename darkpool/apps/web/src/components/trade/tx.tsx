"use client";
import { useEffect, useState } from "react";
import { useChainId, useWaitForTransactionReceipt } from "wagmi";
import { ExternalLink } from "lucide-react";
import type { Hex } from "viem";
import { elysium, elysiumTestnet } from "@darkpool/chain";
import { short } from "@/lib/format";

export function explorerTx(chainId: number, hash: string): string | null {
  if (chainId === elysium.id) return `${elysium.blockExplorers.default.url}/tx/${hash}`;
  if (chainId === elysiumTestnet.id) return `${elysiumTestnet.blockExplorers.default.url}/tx/${hash}`;
  return null;
}

export function TxLink({ hash, chainId }: { hash: string; chainId?: number }) {
  const current = useChainId();
  const url = explorerTx(chainId ?? current, hash);
  if (!url) return <span className="num text-muted" title={hash}>{short(hash, 6)}</span>;
  return (
    <a href={url} target="_blank" rel="noreferrer noopener" className="num inline-flex items-center gap-1 text-accent hover:text-accent-strong">
      {short(hash, 6)} <ExternalLink className="size-3" />
    </a>
  );
}

/** Live transaction status line: pending → confirmed / reverted. */
export function TxStatus({ hash, onDone }: { hash?: Hex; onDone?: () => void }) {
  const r = useWaitForTransactionReceipt({ hash, query: { enabled: Boolean(hash) } });
  const [notified, setNotified] = useState(false);
  useEffect(() => {
    if (r.isSuccess && !notified) { setNotified(true); onDone?.(); }
  }, [r.isSuccess, notified, onDone]);
  if (!hash) return null;
  return (
    <div className="mt-2 flex items-center justify-between gap-2 text-xs">
      <span className={r.isSuccess ? (r.data?.status === "success" ? "text-buy" : "text-sell") : r.isError ? "text-sell" : "text-muted"}>
        {r.isLoading ? "Pending confirmation…" : r.isSuccess ? (r.data?.status === "success" ? "Confirmed" : "Reverted") : r.isError ? "Failed to confirm" : "Submitted"}
      </span>
      <TxLink hash={hash} />
    </div>
  );
}
