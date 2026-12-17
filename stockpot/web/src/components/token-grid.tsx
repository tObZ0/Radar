"use client";

import Link from "next/link";
import { deployed } from "@/lib/config";
import { useTokenList } from "@/lib/hooks";
import { fmtEth, pct } from "@/lib/format";
import { BasketBar } from "./basket-bar";

export function TokenGrid() {
  const { tokens, isLoading, error } = useTokenList();

  if (!deployed) {
    return (
      <Empty title="Contracts not configured" body="Set NEXT_PUBLIC_LAUNCHPAD and NEXT_PUBLIC_VAULT to the deployed addresses to list live tokens." />
    );
  }
  if (error) return <Empty title="Couldn't reach the chain" body={error.message.split("\n")[0] ?? "RPC error"} />;
  if (isLoading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-48 animate-pulse rounded-2xl border border-line bg-card" />
        ))}
      </div>
    );
  }
  if (tokens.length === 0) {
    return (
      <Empty
        title="No projects yet"
        body="Be the first project on Stockpot."
        action={<Link href="/launch" className="mt-4 inline-block rounded-full bg-pot px-5 py-2.5 text-sm font-semibold text-white">Launch a token</Link>}
      />
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {tokens.map((t) => {
        const progress = t.launch ? pct(t.launch.tokensSold, t.launch.curveSupply) : 0;
        return (
          <Link key={t.address} href={`/token/${t.address}`} className="group rounded-2xl border border-line bg-card p-5 transition hover:-translate-y-0.5 hover:shadow-[0_8px_30px_-12px_rgba(22,32,27,.25)]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate font-bold">{t.name}</div>
                <div className="font-mono text-xs text-muted">${t.symbol}</div>
              </div>
              <span className="shrink-0 rounded-full bg-pot-soft px-2 py-0.5 text-[11px] font-semibold text-pot">{t.meta?.category ?? "Project"}</span>
            </div>
            <p className="mt-3 line-clamp-2 min-h-10 text-sm text-muted">{t.meta?.description || "No description provided."}</p>
            {t.basket && <div className="mt-4"><BasketBar assets={t.basket.assets} weights={t.basket.weights} /></div>}
            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-3 text-xs">
              <Stat label="In the pot" value={`${fmtEth(t.pot)} ETH`} />
              <Stat label="Paid out" value={`${fmtEth(t.distributed)} ETH`} />
              <Stat label={t.launch?.migrated ? "Status" : "Curve"} value={t.launch?.migrated ? "Graduated" : `${progress.toFixed(1)}%`} />
            </div>
          </Link>
        );
      })}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-muted">{label}</div>
      <div className="font-mono font-semibold">{value}</div>
    </div>
  );
}

function Empty({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-card px-6 py-12 text-center">
      <div className="font-semibold">{title}</div>
      <p className="mt-1 text-sm text-muted">{body}</p>
      {action}
    </div>
  );
}
