"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useActions } from "@/components/actions";
import { NeedWallet } from "@/components/need-wallet";
import { api, errorText, useToast } from "@/components/providers";
import { useWatchlist } from "@/components/token-extras";
import { Empty, PageHead, QueryState, TokenList } from "@/components/ui";
import { ago } from "@/lib/format";
import type { AlertItem } from "@/lib/types";

const text = (a: AlertItem) => ({ progress: `Sale reaches ${a.threshold}%`, graduation: "Graduates", price_up: `Price rises ${a.threshold}%`, price_down: `Price falls ${a.threshold}%` })[a.type];
export default function Page() { return <><PageHead title="Watchlist and alerts">Alerts appear in the app while you have it open, and wait under the bell when you do not.</PageHead><NeedWallet what="your watchlist" signIn>{() => <Body />}</NeedWallet></>; }
function Body() {
  const list = useWatchlist();
  const { refresh } = useActions();
  const toast = useToast();
  const alerts = useQuery({ queryKey: ["alerts"], queryFn: () => api<{ items: AlertItem[] }>("/api/alerts"), refetchInterval: 15_000 });
  return (
    <div className="grid gap-10">
      <section><h2 className="text-[15px] mb-3">Saved tokens</h2><QueryState q={list}>{list.data?.items.length ? <TokenList items={list.data.items} /> : <Empty title="Nothing saved yet">Choose Save on any token page. <Link className="link" href="/discover">Browse projects</Link></Empty>}</QueryState></section>
      <section><h2 className="text-[15px] mb-3">Your alerts</h2><QueryState q={alerts}>{alerts.data?.items.length ? <ul className="border-y border-line divide-y divide-line">{alerts.data.items.map((a) => (
        <li key={a.id} className="py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="alert-row"><Link href={`/token/${a.token}`} className="font-medium link">{a.symbol}</Link><span className="flex-1 min-w-40">{text(a)}</span><span className={`text-[13px] ${a.status === "triggered" ? "text-leaf font-medium" : "text-soft"}`}>{a.status === "triggered" ? "Triggered" : `Active, set ${ago(a.at)}`}</span>
          <button className="btn btn-quiet btn-small" onClick={async () => { try { await api("/api/alerts", { method: "DELETE", json: { id: a.id } }); await refresh(); } catch (e) { toast(errorText(e), "bad"); } }}>Delete</button></li>
      ))}</ul> : <Empty title="No alerts yet">Set one from a token page for progress, graduation or price moves.</Empty>}</QueryState></section>
    </div>
  );
}
