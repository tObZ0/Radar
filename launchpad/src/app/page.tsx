"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { PermitDemo } from "@/components/permit-demo";
import { PermitFlow } from "@/components/permit-flow";
import { api, useConfig } from "@/components/providers";
import { Empty, Progress, QueryState, Tabs, TokenList } from "@/components/ui";
import { pct } from "@/lib/format";
import type { TokenSummary } from "@/lib/types";

type List = { items: TokenSummary[]; more: boolean };
const FILTERS = [["all", "All"], ["soon", "Graduating soon"], ["graduated", "Graduated"], ["taxfree", "Tax-free"], ["taxed", "Taxed"], ["fair", "Fair Launch"]] as const;
const SORTS = [["volume", "24h volume"], ["mcap", "Market cap"], ["newest", "Newest"], ["progress", "Curve progress"]] as const;

export default function Home() {
  const cfg = useConfig();
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>("volume");
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const near = useQuery({ queryKey: ["tokens", "spotlight"], queryFn: () => api<{ progress: TokenSummary[] }>("/api/leaderboards"), refetchInterval: 20_000 });
  const grid = useQuery({ queryKey: ["tokens", "home", filter, sort], queryFn: () => api<List>(`/api/tokens?filter=${filter}&sort=${sort}&limit=16`), refetchInterval: 20_000, placeholderData: keepPreviousData });
  const spot = near.data?.progress.filter((t) => t.progressBps > 0).slice(0, 4) ?? [];
  return (
    <div className="grid gap-7 grid-cols-[minmax(0,1fr)]">
      <section className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-x-16 gap-y-6 items-center pt-2">
        <div>
          <h1 className="text-[25px] sm:text-[27px] !tracking-[-.02em]">Token launches with terms nobody can change</h1>
          <p className="text-soft text-[14px] mt-2 max-w-[42em]">Each launch needs a permit signed with ML-DSA-65, the post-quantum standard in NIST FIPS 204. Supply is fixed at 1 billion, with no team allocation and no listing fee. <a href="#flow" className="whitespace-nowrap text-accent hover:underline underline-offset-4">How it works</a></p>
        </div>
        <PermitDemo />
      </section>

      <section aria-labelledby="spot" className="border-y border-line lg:grid lg:grid-cols-[130px_minmax(0,1fr)] items-center">
        <h2 id="spot" className="text-[13px] max-lg:pt-3">Graduation Spotlight</h2>
        <QueryState q={near} rows={1}>
          {spot.length === 0 ? <p className="text-soft py-4">No launches are selling yet.</p> : (
            <ol className="grid grid-cols-2 lg:grid-cols-4 max-lg:gap-x-5">
              {spot.map((t) => (
                <li key={t.address} className="min-w-0 lg:border-l border-line"><Link href={`/token/${t.address}`} className="block lg:px-5 py-3 text-[13px] hover:text-accent"><span className="flex justify-between gap-3 mb-2"><span className="truncate">{t.name}</span><span className="text-accent">{pct(t.progressBps)}</span></span><Progress bps={t.progressBps} /></Link></li>
              ))}
            </ol>
          )}
        </QueryState>
      </section>

      <section aria-labelledby="all">
        <h2 id="all" className="sr-only">Projects</h2>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <Tabs label="Filter projects" value={filter} onChange={setFilter} items={FILTERS} />
          <label className="flex items-center gap-2 text-[13px]"><span className="text-soft shrink-0">Sort by</span><select className="field !min-h-8 !py-0 !px-1 !w-auto !border-0" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>{SORTS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
        <QueryState q={grid} rows={4}>
          {grid.data?.items.length ? <TokenList items={grid.data.items} /> : filter === "all" ? <Empty title="No projects have launched yet"><Link href="/create" className="link">Create the first launch</Link></Empty> : <Empty title="No projects match this filter" />}
        </QueryState>
        {grid.data?.more && <div className="mt-5 text-center"><Link href={`/discover?sort=${sort}${filter === "all" ? "" : `&filter=${filter}`}`} className="btn btn-quiet">See all projects</Link></div>}
      </section>

      <section aria-labelledby="flow" className="mt-4"><h2 id="flow" className="text-[15px] mb-4 scroll-mt-20">How a launch is issued</h2><PermitFlow config={cfg} /></section>
    </div>
  );
}
