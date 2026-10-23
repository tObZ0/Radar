"use client";
import Link from "next/link";
import { useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { getChain } from "@radar/chains";
import { cn, shortAddr } from "@/lib/utils";

export function CopyButton({ value, className }: { value: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={cn("rounded p-0.5 text-muted hover:text-fg", className)}
      aria-label="Copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        } catch {}
      }}
    >
      {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </button>
  );
}

type Kind = "wallet" | "token" | "contract" | "deployer" | "pool";
const hrefFor = (kind: Kind, chain: string, a: string) =>
  kind === "token" ? `/app/token/${chain}/${a}` : kind === "contract" ? `/app/contracts?chain=${chain}&address=${a}` : kind === "deployer" ? `/app/deployers?chain=${chain}&address=${a}` : kind === "pool" ? `/app/liquidity?chain=${chain}&pool=${a}` : `/app/wallet/${chain}/${a}`;

export function Address({ address, chain, kind = "wallet", label, full, className }: { address?: string | null; chain: string | number; kind?: Kind; label?: string | null; full?: boolean; className?: string }) {
  const c = getChain(chain);
  if (!address) return <span className="text-muted">—</span>;
  return (
    <span className={cn("inline-flex items-center gap-1 font-mono text-xs", className)}>
      <Link href={hrefFor(kind, c?.slug ?? String(chain), address)} className="hover:text-primary hover:underline">
        {label ?? (full ? address : shortAddr(address))}
      </Link>
      <CopyButton value={address} />
      {c && (
        <a href={`${c.explorerUrl}/address/${address}`} target="_blank" rel="noreferrer noopener" className="text-muted hover:text-fg" aria-label="Open in explorer">
          <ExternalLink className="size-3.5" />
        </a>
      )}
    </span>
  );
}

export function TxLink({ hash, chain, className }: { hash: string; chain: string | number; className?: string }) {
  const c = getChain(chain);
  return (
    <span className={cn("inline-flex items-center gap-1 font-mono text-xs", className)}>
      <Link href={`/app/transactions?chain=${c?.slug ?? chain}&hash=${hash}`} className="hover:text-primary hover:underline">
        {shortAddr(hash, 6)}
      </Link>
      {c && (
        <a href={`${c.explorerUrl}/tx/${hash}`} target="_blank" rel="noreferrer noopener" className="text-muted hover:text-fg" aria-label="Open transaction in explorer">
          <ExternalLink className="size-3.5" />
        </a>
      )}
    </span>
  );
}

export function ChainBadge({ chain }: { chain: string | number }) {
  const c = getChain(chain);
  if (!c) return <span className="text-xs text-muted">{chain}</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs">
      <span className="size-2 rounded-full" style={{ background: c.color }} />
      {c.shortName}
      {c.testnet && <span className="rounded bg-warn/15 px-1 text-[10px] text-warn">testnet</span>}
    </span>
  );
}
