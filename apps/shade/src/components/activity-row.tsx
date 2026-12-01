"use client";

import { ArrowDownLeft, ArrowDownToLine, ArrowUpRight } from "lucide-react";
import type { ActivityItem } from "@/hooks/use-activity";
import { ExplorerLink } from "@/components/explorer-link";
import { TokenAmount } from "@/components/token-amount";
import { Badge } from "@/components/ui/states";
import { formatAmount, shortHex, timeAgo } from "@/lib/format";
import { cn } from "@/lib/cn";

const icons = { received: ArrowDownLeft, sent: ArrowUpRight, swept: ArrowDownToLine };
const titles = { received: "Received", sent: "Sent privately", swept: "Collected" };

export function ActivityRow({ item }: { item: ActivityItem }) {
  const Icon = icons[item.kind];
  let amount: React.ReactNode = "—";
  let detail: React.ReactNode = null;
  let tx: string | undefined;
  let status: React.ReactNode = null;
  if (item.kind === "received") {
    const d = item.payment.decoded;
    amount =
      d.kind === "native" && d.amount !== undefined ? (
        `${formatAmount(d.amount, 18)} HYPE`
      ) : d.kind === "erc20" && d.token && d.amount !== undefined ? (
        <TokenAmount chainId={item.chainId} token={d.token} amount={d.amount} />
      ) : (
        "Amount not announced"
      );
    detail = <>to {shortHex(item.payment.stealthAddress)}{item.payment.sender ? ` · from ${shortHex(item.payment.sender)}` : ""}</>;
    tx = item.payment.txHash;
    if (d.invoiceTag) status = <Badge>invoice</Badge>;
  } else {
    const e = item.entry;
    amount = e.asset.kind === "native" ? `${formatAmount(e.amount, e.decimals || 18)} ${e.symbol || "HYPE"}` : <TokenAmount chainId={e.chainId} token={e.asset.token} amount={e.amount} />;
    if (e.kind === "sent") {
      detail = <>to {e.recipientFingerprint} · via {e.recipientSource}{e.memo ? ` · “${e.memo}”` : ""}</>;
      tx = e.hashes[0];
      if (e.status !== "complete") status = <Badge tone={e.status === "failed" ? "bad" : "warn"}>{e.status}</Badge>;
    } else if (e.kind === "swept") {
      detail = <>from {shortHex(e.stealthAddress)} → {shortHex(e.to)}</>;
      tx = e.txHash;
    }
  }
  return (
    <div className="grid grid-cols-[auto_1fr_auto] items-center gap-4 border-t border-line px-6 py-4 first:border-t-0">
      <div className={cn("grid size-9 place-items-center rounded-xl bg-charcoal shadow-[var(--shadow-panel)]", item.kind === "received" ? "text-ok" : "text-silver")}>
        <Icon className="size-4" strokeWidth={1.7} />
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-sm">
          {titles[item.kind]} {status}
        </div>
        <div className="mt-0.5 truncate text-xs text-mist">{detail}</div>
      </div>
      <div className="text-right">
        <div className={cn("text-sm tabular", item.kind === "received" && "text-ok")}>
          {item.kind === "received" ? "+" : item.kind === "sent" ? "−" : ""}
          {amount}
        </div>
        <div className="mt-0.5 flex items-center justify-end gap-2 text-xs text-mist">
          {item.at ? timeAgo(item.at) : ""}
          {tx && <ExplorerLink tx={tx} chainId={item.chainId}>tx</ExplorerLink>}
        </div>
      </div>
    </div>
  );
}
