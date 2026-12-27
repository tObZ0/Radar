"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { api, useAccountCtx } from "@/components/providers";
import { Addr, Empty, PageHead, QueryState, TokenImage } from "@/components/ui";
import { amount, pct } from "@/lib/format";
import type { TokenSummary } from "@/lib/types";

export default function Page() {
  const { address } = useAccountCtx();
  const q = useQuery({ queryKey: ["leaderboards"], refetchInterval: 20_000, queryFn: () => api<{ volume: TokenSummary[]; progress: TokenSummary[]; creators: { creator: string; graduated: number; launches: number }[] }>("/api/leaderboards") });
  const list = (items: TokenSummary[], value: (t: TokenSummary) => string) => items.length ? <ol className="border-y border-line divide-y divide-line">{items.map((t, i) => <li key={t.address}><Link href={`/token/${t.address}`} className="flex items-center gap-3 py-2 text-[13px] hover:bg-accent-tint"><span className="w-5 text-soft text-right">{i + 1}</span><TokenImage token={t} size={24} /><span className="min-w-0 flex-1 truncate font-medium">{t.name}</span><span className="font-medium whitespace-nowrap">{value(t)}</span></Link></li>)}</ol> : <Empty title="Nothing to rank yet" />;
  return (
    <><PageHead title="Leaderboards" />
      <QueryState q={q} rows={6}>{q.data && <div className="grid gap-8 lg:grid-cols-3 items-start">
        <section><h2 className="text-[15px] mb-1">Top by 24h volume</h2><p className="text-soft text-[13px] mb-3">Ranked across pricing tokens at reference rates.</p>{list(q.data.volume, (t) => `${amount(t.volume24h)} ${t.quote}`)}</section>
        <section><h2 className="text-[15px] mb-1">Closest to graduation</h2><p className="text-soft text-[13px] mb-3">Launches that are still selling.</p>{list(q.data.progress, (t) => pct(t.progressBps))}</section>
        <section><h2 className="text-[15px] mb-1">Top creators</h2><p className="text-soft text-[13px] mb-3">By launches graduated.</p>{q.data.creators.length ? <ol className="border-y border-line divide-y divide-line">{q.data.creators.map((c, i) => <li key={c.creator} className="flex items-center gap-3 py-2"><span className="w-5 text-soft text-right">{i + 1}</span><span className="flex-1"><Addr a={c.creator} you={address} /></span><span className="text-right"><span className="font-medium">{c.graduated} graduated</span><span className="text-soft"> of {c.launches} launched</span></span></li>)}</ol> : <Empty title="No launches have graduated yet" />}</section>
      </div>}</QueryState></>
  );
}
