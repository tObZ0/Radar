"use client";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { amount, exactUnits, short } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Badge, CopyButton } from "./ui";

export function RuneLink({ id, name, symbol, className, showId = true }: { id: string; name: string; symbol?: string | null; className?: string; showId?: boolean }) {
  return (
    <Link href={`/runes/${encodeURIComponent(id)}`} className={cn("group inline-flex min-w-0 items-baseline gap-1.5", className)}>
      {symbol && <span className="w-4 shrink-0 text-center text-muted">{symbol}</span>}
      <span className="truncate font-medium text-ink group-hover:text-accent" title={name}>{name}</span>
      {showId && <span className="shrink-0 font-mono text-[11px] text-faint">{id}</span>}
    </Link>
  );
}

/** Wallet address. Non-standard scripts are shown as such; never given an identity label. */
export function WalletLink({ owner, full, className }: { owner: string; full?: boolean; className?: string }) {
  if (owner === "mint") return <Badge tone="accent">Minted</Badge>;
  if (owner === "burn") return <Badge tone="down">Burned</Badge>;
  if (owner.startsWith("script:")) return <span className="font-mono text-xs text-faint" title={owner}>script {short(owner.slice(7), 6, 4)}</span>;
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <Link href={`/wallets/${owner}`} className="font-mono text-xs text-ink hover:text-accent" title={owner}>
        {full ? owner : short(owner, 8, 6)}
      </Link>
      <CopyButton text={owner} />
    </span>
  );
}

export function TxLink({ txid, full }: { txid: string; full?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Link href={`/tx/${txid}`} className="font-mono text-xs text-ink hover:text-accent" title={txid}>
        {full ? txid : short(txid, 8, 6)}
      </Link>
      <a href={`https://mempool.space/tx/${txid}`} target="_blank" rel="noreferrer noopener" className="text-faint hover:text-ink" aria-label="View on mempool.space">
        <ExternalLink className="size-3" />
      </a>
    </span>
  );
}

export function Amount({ raw, divisibility, symbol, signed, className }: { raw: string; divisibility: number; symbol?: string | null; signed?: boolean; className?: string }) {
  const neg = raw.startsWith("-");
  const text = amount(neg ? raw.slice(1) : raw, divisibility, symbol);
  return (
    <span className={cn("tnum", signed && (neg ? "text-down" : "text-up"), className)} title={exactUnits(raw, divisibility)}>
      {signed ? (neg ? "−" : "+") : ""}
      {text}
    </span>
  );
}

const KIND_TONE = { etch: "accent", mint: "info", burn: "down", transfer: "neutral" } as const;
export function KindBadge({ kind }: { kind: "etch" | "mint" | "burn" | "transfer" }) {
  return <Badge tone={KIND_TONE[kind]}>{kind}</Badge>;
}

export function CoverageNote({ complete }: { complete: boolean }) {
  if (complete) return null;
  return (
    <Badge tone="warn" title="This rune was etched before the index window began. Its balances and supply are only partially observed.">
      partial history
    </Badge>
  );
}
