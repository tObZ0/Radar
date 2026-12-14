"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { useState } from "react";
import { api, qs } from "@/lib/client";
import { ago, etchedAgo, amount, int, pct } from "@/lib/format";
import type { RuneList } from "@/lib/types";
import { CoverageNote, RuneLink } from "../entities";
import { useDebounced } from "../shell";
import { Badge, Button, Card, Empty, ErrorState, Input, PageHeader, Rows, Segmented, Select, Table, Td, Th } from "../ui";

const SORTS = [
  { value: "recent", label: "Recently etched" },
  { value: "holders", label: "Most holders" },
  { value: "volume", label: "Highest volume" },
  { value: "supply", label: "Largest supply" },
  { value: "active", label: "Most active" },
  { value: "trending", label: "Trending" },
  { value: "distributed", label: "Recently distributed" },
] as const;
type Sort = (typeof SORTS)[number]["value"];
const PAGE = 50;

export function ExplorerView() {
  const sp = useSearchParams();
  const router = useRouter();
  const sort = (SORTS.find((s) => s.value === sp.get("sort"))?.value ?? "recent") as Sort;
  const page = Math.max(0, Number(sp.get("page") ?? 0) || 0);
  const mintable = sp.get("mintable") ?? "";
  const complete = sp.get("complete") ?? "";
  const [text, setText] = useState(sp.get("q") ?? "");
  const q = useDebounced(text.trim(), 300);
  const set = (patch: Record<string, string | number | null>) => {
    const next = { sort, page: 0, mintable, complete, q, ...patch } as Record<string, string | number | null>;
    router.replace(`/runes${qs({ sort: next.sort === "recent" ? null : next.sort, page: next.page || null, mintable: next.mintable, complete: next.complete, q: next.q })}`, { scroll: false });
  };
  const query = useQuery({
    queryKey: ["runes", sort, page, mintable, complete, q],
    queryFn: () => api<RuneList>(`/api/runes${qs({ sort, limit: PAGE, offset: page * PAGE, mintable, complete, q })}`),
    placeholderData: keepPreviousData,
  });
  const d = query.data;
  const activitySort = sort === "volume" || sort === "active" || sort === "trending" || sort === "distributed";

  return (
    <div>
      <PageHeader title="Rune Explorer" sub="Every rune the index has observed. Activity sorts rank the 24h before the latest indexed block." />
      <Card
        title={<div className="flex flex-wrap items-center gap-2"><Segmented size="sm" value={sort} onChange={(v) => set({ sort: v })} options={SORTS} /></div>}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Input value={text} onChange={(e) => { setText(e.target.value); }} onBlur={() => set({ q: text.trim() })} onKeyDown={(e) => e.key === "Enter" && set({ q: text.trim() })} placeholder="Filter by name or id" className="h-7 w-44 text-xs" aria-label="Filter runes" />
            <Select value={mintable} onChange={(e) => set({ mintable: e.target.value })} className="h-7 text-xs" aria-label="Mint terms">
              <option value="">All terms</option><option value="true">Has mint terms</option><option value="false">Premine only</option>
            </Select>
            <Select value={complete} onChange={(e) => set({ complete: e.target.value })} className="h-7 text-xs" aria-label="History coverage">
              <option value="">Any coverage</option><option value="true">Full history only</option>
            </Select>
          </div>
        }
      >
        {query.isError ? <ErrorState error={query.error} retry={() => query.refetch()} /> : !d ? <Rows n={12} /> : d.items.length === 0 ? <Empty title="No runes match these filters" /> : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>#</Th><Th>Rune</Th><Th right>Holders</Th><Th right>Circulating</Th><Th right>Mints</Th>
                  <Th right>{activitySort ? "Txs 24h" : "Txs"}</Th>{activitySort && <Th right>Moved 24h</Th>}<Th>Terms</Th><Th right>Etched</Th>
                </tr>
              </thead>
              <tbody>
                {d.items.map((r, i) => (
                  <tr key={r.id} className="hover:bg-hover/40">
                    <Td className="tnum text-xs text-faint">{page * PAGE + i + 1}</Td>
                    <Td><div className="flex items-center gap-2"><RuneLink id={r.id} name={r.spacedName} symbol={r.symbol} className="max-w-[300px]" /><CoverageNote complete={r.complete} />{r.cenotaph && <Badge tone="down">cenotaph</Badge>}</div></Td>
                    <Td right>{int(r.holders)}</Td>
                    <Td right title={`max ${amount(r.maxSupply, r.divisibility)}`}>{amount(r.circulating, r.divisibility)}</Td>
                    <Td right>{r.mintable ? <span title={r.cap ? `cap ${r.cap}` : undefined}>{int(Number(r.mints))}{r.mintProgress !== null && <span className="ml-1 text-[11px] text-faint">{pct(r.mintProgress, 0)}</span>}</span> : <span className="text-faint">—</span>}</Td>
                    <Td right>{activitySort ? int(r.activity24h.txs) : int(r.txCount)}</Td>
                    {activitySort && <Td right>{amount(r.activity24h.moved, r.divisibility)}</Td>}
                    <Td>{r.mintable ? <Badge tone={r.mintOpen ? "up" : "neutral"}>{r.mintOpen ? "open" : "closed"}</Badge> : <Badge>premine</Badge>}{r.turbo && <Badge className="ml-1" tone="info">turbo</Badge>}</Td>
                    <Td right><div className="tnum text-xs">{int(r.block)}</div><div className="text-[11px] text-faint">{etchedAgo(r)}</div></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="mt-3 flex items-center justify-between text-xs text-muted">
              <span className="tnum">{int(page * PAGE + 1)}–{int(page * PAGE + d.items.length)} of {int(d.total)}</span>
              <div className="flex gap-2">
                <Button size="sm" disabled={page === 0} onClick={() => set({ page: page - 1 })}>Previous</Button>
                <Button size="sm" disabled={(page + 1) * PAGE >= d.total} onClick={() => set({ page: page + 1 })}>Next</Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
