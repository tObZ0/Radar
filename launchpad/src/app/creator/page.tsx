"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import type { Address } from "viem";
import { useActions } from "@/components/actions";
import { NeedWallet } from "@/components/need-wallet";
import { api, errorText, useToast } from "@/components/providers";
import { UpdateForm } from "@/components/token-extras";
import { Empty, KindTag, Progress, PageHead, QueryState, Stat, TokenImage } from "@/components/ui";
import { amount, pct, toNum } from "@/lib/format";
import type { TokenSummary } from "@/lib/types";

type L = TokenSummary & { market: Address; feesOwed: string; feesTotal: string; volumeAll: number };
export default function Page() { return <><PageHead title="Creator dashboard">You earn 0.30% of every trade until a launch graduates.</PageHead><NeedWallet what="your launches">{(a) => <Body a={a} />}</NeedWallet></>; }
function Body({ a }: { a: string }) {
  const q = useQuery({ queryKey: ["creator", a], queryFn: () => api<{ launches: L[] }>(`/api/creator?account=${a}`), refetchInterval: 15_000 });
  const { claimFees } = useActions();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [post, setPost] = useState<string | null>(null);
  return <QueryState q={q}>{q.data?.launches.length ? <ul className="grid gap-5">{q.data.launches.map((l) => (
    <li key={l.address} className="card p-4 grid gap-5" data-testid="launch-row">
      <div className="flex flex-wrap items-center gap-4 justify-between"><Link href={`/token/${l.address}`} className="flex items-center gap-3 min-w-0"><TokenImage token={l} /><span className="min-w-0"><span className="font-medium block truncate">{l.name}</span><span className="flex gap-3 text-[13px] text-soft">{l.symbol}<KindTag kind={l.kind} /></span></span></Link>
        <div className="flex gap-2"><button className="btn btn-quiet btn-small" aria-expanded={post === l.address} onClick={() => setPost(post === l.address ? null : l.address)}>Post update</button>
          <button className="btn btn-primary btn-small" disabled={l.feesOwed === "0" || !!busy} onClick={async () => { setBusy(l.address); try { await claimFees(l.address, l.market); toast(`Claimed ${amount(toNum(l.feesOwed))} ${l.quote} in fees.`, "good"); } catch (e) { toast(errorText(e), "bad"); } finally { setBusy(null); } }}>{busy === l.address ? "Claiming" : "Claim fees"}</button></div></div>
      <div><Progress bps={l.progressBps} /><p className="text-[13px] mt-1.5">{l.graduated ? "Graduated. Creator fees have ended." : `${pct(l.progressBps)} sold`}</p></div>
      <dl className="grid grid-cols-2 sm:grid-cols-5 gap-4"><Stat label="Fees earned" value={`${amount(toNum(l.feesTotal))} ${l.quote}`} /><Stat label="Fees to claim" value={`${amount(toNum(l.feesOwed))} ${l.quote}`} /><Stat label="Holders" value={l.holders} /><Stat label="24h volume" value={`${amount(l.volume24h)} ${l.quote}`} /><Stat label="Total volume" value={`${amount(l.volumeAll)} ${l.quote}`} /></dl>
      {post === l.address && <UpdateForm token={l.address} />}
    </li>
  ))}</ul> : <Empty title="You have not created a launch"><Link className="btn btn-primary mt-3" href="/create">Create a launch</Link></Empty>}</QueryState>;
}
