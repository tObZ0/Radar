"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { PermitDemo } from "@/components/permit-demo";
import { PermitFlow } from "@/components/permit-flow";
import { api, useConfig } from "@/components/providers";
import { Empty, Lattice, QueryState, Tabs, TokenGrid, TokenImage } from "@/components/ui";
import { pct, toNum, amount } from "@/lib/format";
import type { TokenSummary } from "@/lib/types";

type List = { items: TokenSummary[]; more: boolean };
export default function Home() {
  const cfg = useConfig();
  const [sort, setSort] = useState<"newest" | "mcap" | "volume" | "progress">("volume");
  const near = useQuery({ queryKey: ["tokens", "spotlight"], queryFn: () => api<{ progress: TokenSummary[] }>("/api/leaderboards"), refetchInterval: 20_000 });
  const grid = useQuery({ queryKey: ["tokens", "home", sort], queryFn: () => api<List>(`/api/tokens?sort=${sort}&limit=12`), refetchInterval: 20_000 });
  const spot = near.data?.progress.filter((t) => t.progressBps > 0).slice(0, 4) ?? [];
  return (
    <div className="grid gap-16 sm:gap-20">
      <section className="grid gap-8 lg:grid-cols-[1.05fr_1fr] lg:gap-14 items-center">
        <div>
          <h1 className="text-[42px] sm:text-[58px]">Launch terms that cannot be rewritten</h1>
          <p className="text-[18px] mt-5 max-w-[34em]">Every token launch here needs a permit signed with ML-DSA-65, the post-quantum signature standard in NIST FIPS 204. The launch contract checks it against your exact terms, once.</p>
          <p className="text-soft mt-3 max-w-[38em]">Fixed supply of 1 billion. No team allocation. No listing fee. Liquidity is burned when a launch sells out.</p>
          <div className="flex flex-wrap gap-3 mt-7"><Link href="/create" className="btn btn-primary">Create a launch</Link><Link href="/discover" className="btn btn-quiet">Browse projects</Link></div>
        </div>
        <PermitDemo />
      </section>

      <section aria-labelledby="flow"><h2 id="flow" className="text-[26px] mb-6">How a launch is issued</h2><PermitFlow config={cfg} /></section>

      <section aria-labelledby="spot">
        <div className="mb-5"><h2 id="spot" className="text-[26px]">Graduation Spotlight</h2><p className="text-soft">The launches closest to selling out.</p></div>
        <QueryState q={near} rows={2}>
          {spot.length === 0 ? <Empty title="No launches are selling yet" /> : (
            <ol className="card divide-y divide-line">
              {spot.map((t) => {
                const target = cfg.quotes.find((q) => q.symbol === t.quote)?.target ?? "0";
                return (
                  <li key={t.address}><Link href={`/token/${t.address}`} className="grid grid-cols-[auto_1fr_auto] md:grid-cols-[auto_200px_1fr_150px] items-center gap-x-4 gap-y-3 p-4 hover:bg-plum-tint">
                    <TokenImage token={t} />
                    <div className="min-w-0"><div className="font-semibold truncate">{t.name}</div><div className="text-soft text-[14px]">{t.symbol}</div></div>
                    <div className="col-span-3 md:col-span-1 row-start-2 md:row-start-auto"><Lattice bps={t.progressBps} /></div>
                    <div className="text-right"><div className="font-semibold text-[18px]">{pct(t.progressBps)}</div><div className="text-soft text-[13px]">of {amount(toNum(target))} {t.quote} target</div></div>
                  </Link></li>
                );
              })}
            </ol>
          )}
        </QueryState>
      </section>

      <section aria-labelledby="all">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
          <h2 id="all" className="text-[26px]">Projects</h2>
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
