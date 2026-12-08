"use client";
import Link from "next/link";
import { Badge, Table } from "@/components/ui/primitives";
import { labelText } from "@/lib/client/labels";
import { cn, fmtDate, fmtNum, fmtPct, fmtUsd, pnlClass, timeAgo } from "@/lib/utils";
import { NetworkTag, walletHref } from "./bits";
import { scoreTone } from "./scores";

export interface WalletRow {
  network: string;
  address: string;
  labels: string[];
  dataMode: "LIVE" | "DEMO";
  realizedPnlUsd: number | null;
  winRate: number | null;
  totalTxs: number;
  swaps: number;
  lastActiveAt: string | null;
  scoreConsistency: number | null;
  scoreEarlyEntry: number | null;
  scoreDiscipline: number | null;
  scoreProfitability: number | null;
  scoreAccumulation: number | null;
  scoreActivity: number | null;
  updatedAt: string;
}

const S = (v: number | null) => <span className={cn("num", scoreTone(v))}>{v ?? "—"}</span>;

export function WalletTable({ rows, sub = "" }: { rows: WalletRow[]; sub?: string }) {
  return (
    <Table>
      <thead>
        <tr>
          <th>Wallet</th>
          <th>Labels</th>
          <th className="!text-right">Realized</th>
          <th className="!text-right">Win</th>
          <th className="!text-right">Txs</th>
          <th className="!text-right" title="Profitability">Prof</th>
          <th className="!text-right" title="Early Entry">Early</th>
          <th className="!text-right" title="Trading Discipline">Disc</th>
          <th className="!text-right" title="Consistency">Cons</th>
          <th className="!text-right" title="Accumulation">Accu</th>
          <th className="!text-right" title="Activity">Act</th>
          <th>Last active</th>
          <th>Analysed</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.network}:${r.address}`}>
            <td>
              <Link href={walletHref(r.network, r.address, sub)} className="group block">
                <span className="mono text-fg group-hover:text-accent">
                  {r.address.slice(0, 10)}…{r.address.slice(-4)}
                </span>
                <span className="mt-0.5 flex items-center gap-1.5">
                  <NetworkTag slug={r.network} />
                  {r.dataMode === "DEMO" ? <span className="rounded-[3px] border border-demo/30 px-1 text-[9.5px] font-medium text-demo">DEMO</span> : null}
                </span>
              </Link>
            </td>
            <td>
              <div className="flex max-w-[260px] flex-wrap gap-1">
                {r.labels.map((l) => (
                  <Badge key={l} tone={l === "smart-money-candidate" ? "violet" : "neutral"}>
                    {labelText(l)}
                  </Badge>
                ))}
              </div>
            </td>
            <td className={cn("num text-right", pnlClass(r.realizedPnlUsd))}>{fmtUsd(r.realizedPnlUsd, { sign: true })}</td>
            <td className="num text-right">{fmtPct(r.winRate)}</td>
            <td className="num text-right text-muted">{fmtNum(r.totalTxs)}</td>
            <td className="text-right">{S(r.scoreProfitability)}</td>
            <td className="text-right">{S(r.scoreEarlyEntry)}</td>
            <td className="text-right">{S(r.scoreDiscipline)}</td>
            <td className="text-right">{S(r.scoreConsistency)}</td>
            <td className="text-right">{S(r.scoreAccumulation)}</td>
            <td className="text-right">{S(r.scoreActivity)}</td>
            <td className="num whitespace-nowrap text-muted">{fmtDate(r.lastActiveAt)}</td>
            <td className="whitespace-nowrap text-[11px] text-faint">{timeAgo(r.updatedAt)}</td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
