"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { PermitDemo } from "@/components/permit-demo";
import { PermitFlow } from "@/components/permit-flow";
import { api, useConfig } from "@/components/providers";
import { FIELD, Plant } from "@/components/plant";
import { Empty, QueryState, Tabs, TokenGrid } from "@/components/ui";
import { pct, toNum, amount } from "@/lib/format";
import type { TokenSummary } from "@/lib/types";

type List = { items: TokenSummary[]; more: boolean };
export default function Home() {
  const cfg = useConfig();
  const [sort, setSort] = useState<"newest" | "mcap" | "volume" | "progress">("volume");
  const near = useQuery({ queryKey: ["tokens", "spotlight"], queryFn: () => api<{ progress: TokenSummary[] }>("/api/leaderboards"), refetchInterval: 20_000 });
  const grid = useQuery({ queryKey: ["tokens", "home", sort], queryFn: () => api<List>(`/api/tokens?sort=${sort}&limit=12`), refetchInterval: 20_000 });
  const spot = near.data?.progress.filter((t) => t.progressBps > 0).slice(0, 6) ?? [];
  return (
    <div className="grid gap-16 sm:gap-20">
      <section className="bleed on-field bg-field-plum -mt-8 sm:-mt-10 overflow-hidden grid gap-x-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] items-center">
        <div className="pt-12 lg:py-16">
          <h1 className="text-[48px] sm:text-[76px] !leading-[.98] !tracking-[-.035em]">Launch terms that cannot be rewritten</h1>
          <p className="text-[18px] mt-6 max-w-[32em]">Every launch needs a permit signed with ML-DSA-65, the post-quantum signature standard in NIST FIPS 204. Its security rests on lattices, so each launch here grows on one.</p>
          <p className="text-soft mt-3 max-w-[36em]">Fixed supply of 1 billion. No team allocation. No listing fee. Liquidity is burned when a launch sells out.</p>
          <div className="flex flex-wrap gap-3 mt-8"><Link href="/create" className="btn btn-primary">Create a launch</Link><Link href="/discover" className="btn btn-quiet">Browse projects</Link></div>
        </div>
        <div className="self-end min-w-0"><PermitDemo /></div>
      </section>

      <section aria-labelledby="spot">
        <div className="mb-6 grid gap-2 md:grid-cols-2 items-end"><h2 id="spot" className="text-[34px] sm:text-[44px]">Graduation Spotlight</h2><p className="text-soft max-w-[40em]">The launches closest to selling out. Each plant is as tall as the share it has sold. When it reaches the top rail, its pool opens and it flowers.</p></div>
        <QueryState q={near} rows={4}>
          {spot.length === 0 ? <Empty title="No launches are selling yet" /> : (
            <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 rounded-[8px] overflow-hidden">
              {spot.map((t) => {
                const target = cfg.quotes.find((q) => q.symbol === t.quote)?.target ?? "0";
                return (
                  <li key={t.address} className="min-w-0"><Link href={`/token/${t.address}`} className={`on-field ${FIELD[t.kind]} group block overflow-hidden h-full`}>
                    <div className="pt-7 overflow-hidden"><Plant seed={t.address} kind={t.kind} progress={t.progressBps / 10_000} rows={20} rail className="w-full" /></div>
                    <div className="relative bg-ink px-4 py-3.5"><div className="text-[24px] font-bold tracking-tight">{pct(t.progressBps)}</div><div className="font-semibold truncate group-hover:underline underline-offset-4">{t.name}</div><div className="text-soft text-[13px]">of {amount(toNum(target))} {t.quote} target</div></div>
                  </Link></li>
                );
              })}
            </ol>
          )}
        </QueryState>
      </section>

      <section aria-labelledby="flow"><h2 id="flow" className="text-[34px] sm:text-[44px] mb-7">How a launch is issued</h2><PermitFlow config={cfg} /></section>

      <section aria-labelledby="all">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
          <h2 id="all" className="text-[34px] sm:text-[44px]">Projects</h2>
          <Tabs label="Sort projects" value={sort} onChange={setSort} items={[["volume", "24h volume"], ["mcap", "Market cap"], ["newest", "Newest"], ["progress", "Progress"]]} />
        </div>
        <QueryState q={grid} rows={4}>
          {grid.data?.items.length ? <TokenGrid items={grid.data.items} /> : <Empty title="No projects have launched yet"><Link href="/create" className="link">Create the first launch</Link></Empty>}
        </QueryState>
        {grid.data?.more && <div className="mt-6 text-center"><Link href="/discover" className="btn btn-quiet">See all projects</Link></div>}
      </section>
    </div>
  );
}
