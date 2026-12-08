"use client";
import Link from "next/link";
import { useState } from "react";
import { Check, Copy, ExternalLink, FlaskConical, Info } from "lucide-react";
import type { Confidence, EvidenceRef, NetworkContext } from "@radar/dna";
import { Badge, Tip } from "@/components/ui/primitives";
import { cn, fmtDate, short, timeAgo } from "@/lib/utils";

export const walletHref = (network: string, address: string, sub = "") => `/wallet/${network}/${address}${sub}`;

export function CopyButton({ text, className }: { text: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      aria-label="Copy"
      className={cn("text-faint hover:text-fg-2 [&_svg]:size-3", className)}
      onClick={(e) => {
        e.preventDefault();
        void navigator.clipboard?.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
    >
      {done ? <Check /> : <Copy />}
    </button>
  );
}

export function AddressLink({ network, address, label, className, chars = 6 }: { network: string; address: string; label?: string | null; className?: string; chars?: number }) {
  return (
    <Link href={walletHref(network, address)} className={cn("mono whitespace-nowrap text-fg-2 hover:text-accent", className)} title={address}>
      {label ?? short(address, chars)}
    </Link>
  );
}

export function NetworkTag({ slug, name, className }: { slug: string; name?: string; className?: string }) {
  const color: Record<string, string> = { ethereum: "#8c9eff", base: "#3c7bff", arbitrum: "#55a4ec", optimism: "#ff5a5f", polygon: "#a179f0", bsc: "#f0b90b", avalanche: "#e84142", robinhood: "#c5f04a", demo: "#c49bff" };
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[11px] text-fg-2", className)}>
      <span className="size-1.5 rounded-full" style={{ background: color[slug] ?? "#8a8f9d" }} />
      {name ?? slug}
    </span>
  );
}

const CONF_TONE: Record<Confidence, "up" | "accent" | "warn" | "neutral"> = { high: "up", medium: "accent", low: "warn", insufficient: "neutral" };
export function ConfidenceBadge({ c, className }: { c: Confidence; className?: string }) {
  return (
    <Badge tone={CONF_TONE[c]} className={className}>
      {c === "insufficient" ? "insufficient data" : `${c} confidence`}
    </Badge>
  );
}

export function DemoBadge({ className }: { className?: string }) {
  return (
    <Tip content="Synthetic data from the built-in demo network. Not real on-chain activity.">
      <Badge tone="demo" className={cn("cursor-help", className)}>
        <FlaskConical className="size-3" /> DEMO DATA
      </Badge>
    </Tip>
  );
}

export function DemoBanner({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-start gap-2.5 rounded-md border border-demo/25 bg-demo/[0.06] px-3 py-2 text-xs text-fg-2", className)} role="note">
      <FlaskConical className="mt-px size-3.5 shrink-0 text-demo" />
      <p>
        <span className="font-medium text-demo">Demo network.</span> Every transaction, price and wallet on this profile is synthetic, generated deterministically so the
        engine can be evaluated without provider keys. It is never mixed with live data. Transaction hashes do not exist on any real chain.
      </p>
    </div>
  );
}

export function Freshness({ generatedAt, complete, className }: { generatedAt: number; complete?: boolean; className?: string }) {
  const ageMin = (Date.now() / 1000 - generatedAt) / 60;
  const tone = ageMin < 60 ? "bg-up" : ageMin < 24 * 60 ? "bg-warn" : "bg-down";
  return (
    <Tip content={`Profile computed ${fmtDate(generatedAt, true)}.${complete === false ? " History was truncated by the page limit: older activity is not included." : ""}`}>
      <span className={cn("inline-flex cursor-help items-center gap-1.5 text-[11px] text-muted", className)}>
        <span className={cn("size-1.5 rounded-full", tone)} />
        Updated {timeAgo(generatedAt)}
        {complete === false ? <span className="text-warn">· partial history</span> : null}
      </span>
    </Tip>
  );
}

export function TxLink({ hash, network, className, children }: { hash: string; network: Pick<NetworkContext, "explorerUrl" | "demo">; className?: string; children?: React.ReactNode }) {
  if (network.demo)
    return (
      <Tip content="Synthetic demo transaction: not on any real chain.">
        <span className={cn("mono cursor-help text-muted", className)}>{children ?? short(hash, 6)}</span>
      </Tip>
    );
  return (
    <a href={`${network.explorerUrl.replace(/\/$/, "")}/tx/${hash}`} target="_blank" rel="noopener noreferrer" className={cn("mono inline-flex items-center gap-1 text-fg-2 hover:text-accent", className)}>
      {children ?? short(hash, 6)}
      <ExternalLink className="size-2.5 opacity-60" />
    </a>
  );
}

export function EvidenceList({ evidence, network, max = 6, className }: { evidence: EvidenceRef[]; network: Pick<NetworkContext, "explorerUrl" | "demo">; max?: number; className?: string }) {
  const [all, setAll] = useState(false);
  if (!evidence.length) return <p className={cn("text-xs text-faint", className)}>No supporting transactions.</p>;
  const shown = all ? evidence : evidence.slice(0, max);
  return (
    <div className={className}>
      <ul className="divide-y divide-line rounded-md border border-line">
        {shown.map((e, i) => (
          <li key={`${e.hash}-${i}`} className="flex items-center gap-3 px-2.5 py-1.5 text-xs">
            <span className="num w-[84px] shrink-0 text-faint">{fmtDate(e.timestamp)}</span>
            <span className="min-w-0 flex-1 truncate text-fg-2">{e.label}</span>
            <TxLink hash={e.hash} network={network} className="shrink-0 text-[11px]" />
          </li>
        ))}
      </ul>
      {evidence.length > max ? (
        <button className="mt-1.5 text-[11px] text-muted hover:text-fg-2" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${evidence.length} transactions`}
        </button>
      ) : null}
    </div>
  );
}

export function Unavailable({ reason, className }: { reason?: string; className?: string }) {
  return (
    <Tip content={reason ?? "Not enough data to compute this value. Unavailable is not zero."}>
      <span className={cn("inline-flex cursor-help items-center gap-1 text-muted", className)}>
        n/a <Info className="size-3 text-faint" />
      </span>
    </Tip>
  );
}
