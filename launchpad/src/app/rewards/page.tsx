"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import type { Address } from "viem";
import { useActions } from "@/components/actions";
import { NeedWallet } from "@/components/need-wallet";
import { api, errorText, useToast } from "@/components/providers";
import { Empty, PageHead, QueryState, Stat, TokenImage, Tx } from "@/components/ui";
import { ago, amount, toNum } from "@/lib/format";

interface R { items: { token: Address; name: string; symbol: string; image: string | null; quote: string; distributor: Address | null; graduated: boolean; balance: string; totalPaid: string; claimable: string; claimed: string }[]; history: { id: string; token: Address; symbol: string; quote: string; amount: string; txHash: string; at: number }[] }
export default function Page() { return <><PageHead title="Holder rewards">Taxed tokens pay part of their pool tax to holders, in the token the launch is priced in.</PageHead><NeedWallet what="your rewards">{(a) => <Body a={a} />}</NeedWallet></>; }
function Body({ a }: { a: string }) {
  const q = useQuery({ queryKey: ["rewards", a], queryFn: () => api<R>(`/api/rewards?account=${a}`), refetchInterval: 15_000 });
  const { claimDividends } = useActions();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  return <QueryState q={q}>{q.data && (
    <div className="grid gap-10">
      {q.data.items.length ? <ul className="grid gap-4">{q.data.items.map((i) => (
        <li key={i.token} className="card p-4 grid gap-4 md:grid-cols-[220px_1fr_auto] items-center" data-testid="reward">
          <Link href={`/token/${i.token}`} className="flex items-center gap-3 min-w-0"><TokenImage token={{ ...i, address: i.token }} /><span className="min-w-0"><span className="font-semibold block truncate">{i.name}</span><span className="text-soft text-[14px]">{i.symbol}</span></span></Link>
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4"><Stat label="Claimable" value={`${amount(toNum(i.claimable))} ${i.quote}`} /><Stat label="You claimed" value={`${amount(toNum(i.claimed))} ${i.quote}`} /><Stat label="Paid to all holders" value={`${amount(toNum(i.totalPaid))} ${i.quote}`} /><Stat label="You hold" value={amount(toNum(i.balance))} /></dl>
          <button className="btn btn-primary" disabled={i.claimable === "0" || !!busy} onClick={async () => { setBusy(i.token); try { await claimDividends(i.token, i.distributor); toast(`Claimed ${amount(toNum(i.claimable))} ${i.quote}.`, "good"); } catch (e) { toast(errorText(e), "bad"); } finally { setBusy(null); } }}>{busy === i.token ? "Claiming" : "Claim"}</button>
          {!i.graduated && <p className="text-soft text-[14px] md:col-span-3">Dividends start after this launch graduates.</p>}
        </li>
      ))}</ul> : <Empty title="You do not hold any taxed tokens"><Link href="/discover?filter=taxed" className="link">Browse taxed launches</Link></Empty>}
      <section><h2 className="text-[20px] mb-3">Your claims</h2>{q.data.history.length ? <ul className="card divide-y divide-line">{q.data.history.map((h) => <li key={h.id} className="p-4 flex flex-wrap justify-between gap-x-6 gap-y-1"><span><span className="font-medium">{amount(toNum(h.amount))} {h.quote}</span> from {h.symbol}</span><span className="text-soft text-[14px]">{ago(h.at)} <span className="ml-3"><Tx hash={h.txHash} /></span></span></li>)}</ul> : <Empty title="No claims yet" />}</section>
    </div>
  )}</QueryState>;
}
