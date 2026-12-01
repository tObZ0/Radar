"use client";
import { ChevronDown } from "lucide-react";
import { useDeployment, useTrades, useStats } from "@/lib/hooks";
import { fmtAmount, fmtPriceX18 } from "@/lib/format";
import { Badge } from "@/components/ui";

export function PairBar() {
  const { tokens, status, dep } = useDeployment();
  const trades = useTrades();
  const stats = useStats();
  const last = trades.data?.trades?.[0];
  const day = stats.data?.daily?.[0];
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-line bg-panel px-4 py-3">
      <button className="flex items-center gap-2 text-[15px] font-semibold" title="WHYPE/USDC is the only market at launch">
        {tokens?.base.symbol ?? "WHYPE"} <span className="text-faint">/</span> {tokens?.quote.symbol ?? "USDC"} <ChevronDown className="size-4 text-faint" />
      </button>
      {dep ? <Badge tone={status === "LIVE-MAINNET" ? "buy" : status === "LIVE-TESTNET" ? "accent" : "warn"}>{status}</Badge> : <Badge tone="warn">not deployed</Badge>}
      <Metric k="Last clear" v={last ? fmtPriceX18(last.price_x18) : "—"} />
      <Metric k="Today volume" v={day ? `${fmtAmount(BigInt(day.base_volume.split(".")[0] || "0"), 18, 2)} WHYPE` : "—"} />
      <Metric k="Today batches" v={day ? String(day.batches) : "—"} />
      <div className="ml-auto text-xs text-faint">No public order book: other traders&apos; unfilled orders are never shown.</div>
    </div>
  );
}

function Metric({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-faint">{k}</div>
      <div className="num text-[13px] text-fg">{v}</div>
    </div>
  );
}
