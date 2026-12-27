"use client";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api } from "@/components/providers";
import { Empty, Loading, PageHead, QueryState, Tabs, TokenGrid } from "@/components/ui";
import type { TokenSummary } from "@/lib/types";

const FILTERS = [["all", "All"], ["taxfree", "Tax-free"], ["taxed", "Taxed"], ["fair", "Fair Launch"], ["soon", "Graduating soon"], ["graduated", "Graduated"], ["okb", "Priced in OKB"], ["xstocks", "Priced in xStocks"]] as const;
const SORTS = [["newest", "Newest"], ["mcap", "Market cap"], ["volume", "24h volume"], ["progress", "Curve progress"]] as const;

export default function Page() { return <Suspense fallback={<Loading />}><Discover /></Suspense>; }
function Discover() {
  const params = useSearchParams();
  const router = useRouter();
  const pick = <T extends string>(list: readonly (readonly [T, string])[], v: string | null) => list.find(([k]) => k === v)?.[0] ?? list[0][0];
  const filter = pick(FILTERS, params.get("filter")), sort = pick(SORTS, params.get("sort")), q = params.get("q") ?? "";
  const [text, setText] = useState(q);
  const set = (next: Record<string, string>) => { const p = new URLSearchParams(params); for (const [k, v] of Object.entries(next)) { if (v) p.set(k, v); else p.delete(k); } router.replace(`/discover?${p}`, { scroll: false }); };
  useEffect(() => { if (text === q) return; const t = setTimeout(() => set({ q: text.trim() }), 250); return () => clearTimeout(t); }); // debounce typing
  const list = useInfiniteQuery({
    queryKey: ["tokens", "discover", filter, sort, q], initialPageParam: 0, placeholderData: keepPreviousData, refetchInterval: 30_000,
    queryFn: ({ pageParam }) => api<{ items: TokenSummary[]; more: boolean }>(`/api/tokens?${new URLSearchParams({ filter, sort, q, offset: String(pageParam), limit: "24" })}`),
    getNextPageParam: (last, all) => (last.more ? all.length * 24 : undefined),
  });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <>
      <PageHead title="Discover projects" />
      <div className="grid gap-4 mb-6">
        <div className="flex flex-col sm:flex-row gap-3">
          <label className="flex-1"><span className="sr-only">Search</span><input className="field" type="search" maxLength={80} value={text} onChange={(e) => setText(e.target.value)} placeholder="Name, ticker or contract address" /></label>
          <label className="flex items-center gap-2 text-[14px]"><span className="shrink-0">Sort by</span><select className="field sm:w-44" value={sort} onChange={(e) => set({ sort: e.target.value })}>{SORTS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
        <Tabs label="Filter" value={filter} onChange={(f) => set({ filter: f === "all" ? "" : f })} items={FILTERS} />
        {filter === "soon" && <p className="text-soft text-[14px]">Launches that are at least 70% sold.</p>}
      </div>
      <QueryState q={list} rows={5}>
        {items.length ? <TokenGrid items={items} /> : <Empty title="No projects match"><button className="link" onClick={() => { setText(""); router.replace("/discover"); }}>Clear search and filters</button></Empty>}
        {list.hasNextPage && <div className="text-center mt-6"><button className="btn btn-quiet" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>{list.isFetchingNextPage ? "Loading" : "Show more"}</button></div>}
      </QueryState>
    </>
  );
}
