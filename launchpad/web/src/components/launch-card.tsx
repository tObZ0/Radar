"use client";
import Link from "next/link";
import { Badge } from "./ui";
import type { LaunchView } from "@/lib/launches";
import { compact, hype, relative } from "@/lib/format";

export function statusBadge(l: Pick<LaunchView, "status" | "unlockAt">) {
  if (l.status === 2) return <Badge tone="neutral">Released</Badge>;
  if (l.status === 3) return <Badge tone="bad" dot>Slashed</Badge>;
  return <Badge tone="ok" dot>Bond locked</Badge>;
}

export function price(l: Pick<LaunchView, "reserveNative" | "reserveToken">) {
  if (l.reserveToken === 0n) return null;
  return Number(l.reserveNative) / Number(l.reserveToken);
}

export function LaunchCard({ l }: { l: LaunchView }) {
  const p = price(l);
  return (
    <Link href={`/launches/${l.id}`} className="spot group block rounded-2xl border border-line bg-ink-850 p-5 shadow-card transition-all duration-300 ease-soft hover:-translate-y-1 hover:border-violet-500/30 hover:shadow-lift">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-line-strong bg-gradient-to-br from-violet-500/25 to-ink-750 font-mono text-[13px] font-semibold text-violet-200 transition-transform duration-500 group-hover:scale-105">
            {l.symbol.slice(0, 2)}
          </div>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-semibold text-fg">{l.name}</div>
            <div className="text-[12px] text-fg-faint">${l.symbol} · #{l.id.toString()}</div>
          </div>
        </div>
        {statusBadge(l)}
      </div>
      <div className="mt-5 grid grid-cols-3 gap-3 text-[12px]">
        <div>
          <div className="text-fg-faint">Bond</div>
          <div className="mt-0.5 font-medium tabular-nums text-fg">{hype(l.bondAmount, 2)}</div>
        </div>
        <div>
          <div className="text-fg-faint">Liquidity</div>
          <div className="mt-0.5 font-medium tabular-nums text-fg">{hype(l.reserveNative, 2)}</div>
        </div>
        <div>
          <div className="text-fg-faint">{l.status === 1 ? "Unlocks" : "Supply"}</div>
          <div className="mt-0.5 font-medium tabular-nums text-fg">{l.status === 1 ? relative(l.unlockAt) : compact(l.totalSupply)}</div>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[11.5px] text-fg-faint">
        <span>Launched {relative(l.createdAt)}</span>
        <span className="tabular-nums">{p ? `${p.toPrecision(3)} HYPE` : "—"}</span>
      </div>
    </Link>
  );
}
