"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { PermitDemo } from "@/components/permit-demo";
import { PermitFlow } from "@/components/permit-flow";
import { api, useConfig } from "@/components/providers";
import { Empty, LaunchTile, Lattice, QueryState, Tabs, TokenGrid } from "@/components/ui";
import { KIND_LABEL } from "@/lib/brand";
import { amount, pct } from "@/lib/format";
import type { TokenSummary } from "@/lib/types";

type List = { items: TokenSummary[]; more: boolean };
const FILTERS = [["all", "All"], ["soon", "Graduating soon"], ["graduated", "Graduated"], ["taxfree", "Tax-free"], ["taxed", "Taxed"], ["fair", "Fair Launch"]] as const;
const SORTS = [["volume", "24h volume"], ["mcap", "Market cap"], ["newest", "Newest"], ["progress", "Curve progress"]] as const;

export default function Home() {
  const cfg = useConfig();
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>("volume");
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const near = useQuery({ queryKey: ["tokens", "spotlight"], queryFn: () => api<{ progress: TokenSummary[] }>("/api/leaderboards"), refetchInterval: 20_000 });
  const grid = useQuery({ queryKey: ["tokens", "home", filter, sort], queryFn: () => api<List>(`/api/tokens?filter=${filter}&sort=${sort}&limit=12`), refetchInterval: 20_000, placeholderData: keepPreviousData });
  const spot = near.data?.progress.filter((t) => t.progressBps > 0).slice(0, 3) ?? [];
  return (
    <div className="grid gap-7 grid-cols-[minmax(0,1fr)]">
      <section className="bg-field-plum rounded-[8px] overflow-hidden grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-x-8 px-5 sm:px-8">
        <div className="relative z-10 py-7 sm:py-9 self-center">
          <h1 className="text-[34px] sm:text-[46px] !leading-[1.02]">Launch terms that cannot be rewritten</h1>
          <p className="text-[16px] mt-4 max-w-[34em]">Every launch needs a permit signed with ML-DSA-65, the post-quantum signature standard in NIST FIPS 204. Change one term and the permit fails.</p>
          <p className="text-[14px] text-white/75 mt-2 max-w-[38em]">Fixed supply of 1 billion. No team allocation. No listing fee. Liquidity is burned when a launch sells out.</p>
          <div className="flex flex-wrap gap-3 mt-6"><Link href="/create" className="btn btn-primary">Create a launch</Link><Link href="#flow" className="btn border border-white/40 hover:border-white">See how it works</Link></div>
        </div>
        <PermitDemo />
      </section>

      <section aria-labelledby="spot">
        <div className="mb-3 flex flex-wrap items-baseline gap-x-3"><h2 id="spot" className="text-[18px]">Graduation Spotlight</h2><p className="text-soft text-[14px]">Closest to selling out. Their pools open when they do.</p></div>
        <QueryState q={near} rows={1}>
          {spot.length === 0 ? <Empty title="No launches are selling yet" /> : (
            <ol className="grid gap-3.5 grid-cols-[minmax(0,1fr)] md:grid-cols-3">
              {spot.map((t) => (
                <li key={t.address} className="min-w-0"><Link href={`/token/${t.address}`} className="card p-3 flex items-center gap-3.5 hover:border-plum transition-colors">
                  <LaunchTile t={t} className="w-14 h-16 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3"><span className="font-semibold truncate">{t.name}</span><span className="text-plum font-bold text-[18px]">{pct(t.progressBps)}</span></div>
                    <div className="flex justify-between gap-3 text-soft text-[13px] mb-1.5"><span className="truncate">Market cap {amount(t.marketCap)} {t.quote}</span><span className="shrink-0">{KIND_LABEL[t.kind]}</span></div>
                    <Lattice bps={t.progressBps} />
                  </div>
                </Link></li>
              ))}
            </ol>
          )}
        </QueryState>
      </section>

      <section aria-labelledby="all">
        <h2 id="all" className="sr-only">Projects</h2>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
          <Tabs label="Filter projects" value={filter} onChange={setFilter} items={FILTERS} />
          <label className="flex items-center gap-2 text-[14px]"><span className="text-soft shrink-0">Sort by</span><select className="field !min-h-[36px] !py-1 !w-auto text-[14px]" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>{SORTS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
        <QueryState q={grid} rows={4}>
          {grid.data?.items.length ? <TokenGrid items={grid.data.items} /> : filter === "all" ? <Empty title="No projects have launched yet"><Link href="/create" className="link">Create the first launch</Link></Empty> : <Empty title="No projects match this filter" />}
        </QueryState>
        {grid.data?.more && <div className="mt-5 text-center"><Link href={`/discover?sort=${sort}${filter === "all" ? "" : `&filter=${filter}`}`} className="btn btn-quiet">See all projects</Link></div>}
      </section>

      <section aria-labelledby="flow" className="mt-6"><h2 id="flow" className="text-[24px] mb-4 scroll-mt-20">How a launch is issued</h2><PermitFlow config={cfg} /></section>
    </div>
  );
}
