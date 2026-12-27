"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { NeedWallet } from "@/components/need-wallet";
import { api, useConfig } from "@/components/providers";
import { Empty, PageHead, QueryState, Stat, TokenList, TokenImage } from "@/components/ui";
import { amount, toNum } from "@/lib/format";
import type { TokenSummary } from "@/lib/types";

interface P { holdings: { token: TokenSummary; balance: string; value: number }[]; created: TokenSummary[]; balances: Record<string, string> | null }
export default function Page() { return <><PageHead title="Portfolio" /><NeedWallet what="your portfolio">{(a) => <Body a={a} />}</NeedWallet></>; }
function Body({ a }: { a: string }) {
  const cfg = useConfig();
  const q = useQuery({ queryKey: ["portfolio", a], queryFn: () => api<P>(`/api/portfolio?account=${a}`), refetchInterval: 15_000 });
  return <QueryState q={q}>{q.data && (
    <div className="grid gap-10">
      {q.data.balances && <section><h2 className="text-[15px] mb-3">Demo balances</h2><dl className="card p-4 grid grid-cols-2 sm:grid-cols-4 gap-4">{Object.entries(q.data.balances).map(([s, v]) => <Stat key={s} label={s} value={amount(toNum(v))} />)}</dl></section>}
      <section><h2 className="text-[15px] mb-3">Holdings</h2>
        {q.data.holdings.length ? <ul className="border-y border-line divide-y divide-line">{q.data.holdings.map((h) => (
          <li key={h.token.address}><Link href={`/token/${h.token.address}`} className="flex items-center gap-4 py-2.5 hover:bg-accent-tint"><TokenImage token={h.token} /><div className="min-w-0 flex-1"><div className="font-medium truncate">{h.token.name}</div><div className="text-soft text-[13px]">{amount(toNum(h.balance))} {h.token.symbol}</div></div><div className="text-right"><div className="font-medium">{amount(h.value)} {h.token.quote}</div><div className="text-soft text-[13px]">at the current {cfg.mode === "demo" ? "example " : ""}price</div></div></Link></li>
        ))}</ul> : <Empty title="You do not hold any launches yet"><Link className="link" href="/discover">Browse projects</Link></Empty>}
      </section>
      <section><h2 className="text-[15px] mb-3">Created launches</h2>{q.data.created.length ? <TokenList items={q.data.created} /> : <Empty title="You have not created a launch"><Link className="link" href="/create">Create a launch</Link></Empty>}</section>
    </div>
  )}</QueryState>;
}
