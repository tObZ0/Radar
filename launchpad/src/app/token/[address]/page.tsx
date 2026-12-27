"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { PriceChart } from "@/components/chart";
import { api, useAccountCtx, useConfig } from "@/components/providers";
import { SafetyList } from "@/components/safety";
import { AlertForm, UpdateForm, WatchButton } from "@/components/token-extras";
import { TradePanel } from "@/components/trade-panel";
import { Addr, Copy, Empty, KindTag, LaunchTile, Lattice, Price, QueryState, Stat, Tabs, Tx } from "@/components/ui";
import { ago, amount, pct, price, toNum } from "@/lib/format";
import type { TokenDetail } from "@/lib/types";

export default function Page() {
  const { address } = useParams<{ address: string }>();
  const q = useQuery({ queryKey: ["token", address], queryFn: () => api<TokenDetail>(`/api/tokens/${address}`), refetchInterval: 10_000 });
  return <QueryState q={q} rows={5}>{q.data && <Token t={q.data} />}</QueryState>;
}

function Token({ t }: { t: TokenDetail }) {
  const cfg = useConfig();
  const { address } = useAccountCtx();
  const [tab, setTab] = useState<"trades" | "holders" | "updates" | "dividends">("trades");
  const rate = cfg.quotes.find((q) => q.symbol === t.quote)?.usdRate;
  const mine = address?.toLowerCase() === t.creator.toLowerCase();
  const raised = toNum(t.state.raised), target = toNum(t.state.target);
  const day = dayRange(t);
  const tabs = [["trades", "Trades"], ["holders", `Holders (${t.holders})`], ["updates", `Updates (${t.updates.length})`], ...(t.kind === "taxed" ? [["dividends", "Dividends"] as const] : [])] as [typeof tab, string][];
  return (
    <div className="grid gap-4 grid-cols-[minmax(0,1fr)]">
      <Link href="/discover" className="text-soft hover:text-ink text-[14px] justify-self-start">← All projects</Link>
      <section className="card overflow-hidden">
        <div className="p-4 sm:p-5 grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] items-center">
          <div className="flex gap-4 min-w-0"><LaunchTile t={t} className="w-[84px] h-24 shrink-0" />
            <div className="min-w-0 self-center"><h1 className="text-[28px] sm:text-[34px] break-words">{t.name}</h1><div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-2 text-[14px]"><span className="font-medium">{t.symbol}</span><KindTag kind={t.kind} />{t.isExample && <span className="text-[13px] text-soft">Example project</span>}</div></div>
          </div>
          <div className="lg:border-l lg:border-line lg:pl-6 min-w-0">
            <p className="text-soft text-[13px]">Price</p>
            <p className="flex flex-wrap items-baseline gap-x-3"><span className="text-[26px] font-bold tracking-tight"><Price v={t.price} quote={t.quote} /></span>{day && <span className={`font-semibold text-[14px] ${day.change < 0 ? "text-rust" : "text-leaf"}`}>{day.change >= 0 ? "+" : "\u2212"}{Math.abs(day.change).toFixed(1)}% <span className="text-soft font-normal">{day.label}</span></span>}</p>
            {day && day.hi > day.lo && <div className="mt-2 max-w-[340px]"><div className="relative h-1 rounded-full bg-[#43334d]"><span className="absolute top-1/2 size-2.5 -translate-1/2 rotate-45 bg-plum" style={{ left: `${((t.price - day.lo) / (day.hi - day.lo)) * 100}%` }} /></div><div className="flex justify-between text-soft text-[12px] mt-1.5"><span>Low {price(day.lo)}</span><span>High {price(day.hi)}</span></div></div>}
          </div>
          <WatchButton token={t.address} />
        </div>
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-line px-4 sm:px-5 py-3.5">
          <Stat label="Market cap" value={`${amount(t.marketCap)} ${t.quote}`} note={rate ? `About $${amount(t.marketCap * rate)} at ${cfg.mode === "demo" ? "an example" : "a set"} rate` : undefined} />
          <Stat label="24h volume" value={`${amount(t.volume24h)} ${t.quote}`} />
          <Stat label={t.graduated ? "In the pool" : "Raised"} value={`${amount(t.graduated ? toNum(t.state.poolQuote) : raised)} ${t.quote}`} />
          <Stat label="Holders" value={t.holders.toLocaleString("en")} />
        </dl>
        <div className="border-t border-line px-4 sm:px-5 py-3.5" role="group" aria-label="Graduation status" data-testid="status">
          <div className="flex justify-between gap-4 mb-2"><h2 className="text-[15px]">{t.graduated ? "Graduated" : `${pct(t.progressBps)} sold`}</h2><span className="text-soft text-[14px] text-right">{t.graduated ? `${t.graduatedAt ? ago(t.graduatedAt) : ""}` : `${amount(raised)} of ${amount(target)} ${t.quote} raised`}</span></div>
          <Lattice bps={t.progressBps} />
          <p className="text-soft text-[13px] mt-2">{t.graduated ? `Trading happens in the Uniswap V2 pool, which holds ${amount(toNum(t.state.poolQuote))} ${t.quote} and ${amount(toNum(t.state.poolToken))} ${t.symbol}. Its liquidity tokens are burned.`
            : t.kind === "fair" ? "When all 1,000 shares are sold, the raise and the reserved 50% of supply go into a Uniswap V2 pool and the liquidity is burned."
            : "When the curve sells out, the raise and the reserved 20% of supply go into a Uniswap V2 pool and the liquidity is burned."}</p>
        </div>
      </section>
      <div className="grid gap-4 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_380px] items-start">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 min-w-0 lg:col-start-1 lg:row-start-1">
          <PriceChart series={t.series} quote={t.quote} startedAt={t.createdAt} example={cfg.mode === "demo"} />
        </div>
        <aside className="grid grid-cols-[minmax(0,1fr)] gap-4 min-w-0 lg:col-start-2 lg:row-span-2">
          <TradePanel key={t.address} t={t} />
          <section className="card p-4"><h2 className="text-[17px]">Launch checks</h2><SafetyList items={t.safety} /></section>
          <AlertForm t={t} />
        </aside>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 min-w-0 lg:col-start-1">
          <section className="card p-4">
            <Tabs label="Activity" value={tab} onChange={setTab} items={tabs} />
            <div className="mt-3">
              {tab === "trades" && (t.trades.length ? <Table head={["Side", "Amount", t.symbol, "Trader", "Time", "Transaction"]} rows={t.trades.map((x) => [
                <span key="s" className={x.side === "buy" ? "text-leaf font-medium" : "text-rust font-medium"}>{x.side === "buy" ? "Buy" : "Sell"}</span>, `${amount(toNum(x.quoteAmount))} ${t.quote}`, amount(toNum(x.tokenAmount)), <Addr key="a" a={x.trader} you={address} />, ago(x.at), <Tx key="t" hash={x.txHash} />])} /> : <Empty title="No trades yet" />)}
              {tab === "holders" && (t.topHolders.length ? <Table head={["Holder", t.symbol, "Share of supply"]} rows={t.topHolders.map((h) => [<span key="a"><Addr a={h.account} you={address} />{h.isCreator && <span className="text-soft"> (creator)</span>}</span>, amount(toNum(h.balance)), `${h.share.toFixed(2)}%`])} /> : <Empty title="No holders yet" />)}
              {tab === "updates" && <div className="grid gap-5">{mine && <UpdateForm token={t.address} />}{t.updates.length ? <ul className="divide-y divide-line">{t.updates.map((u) => <li key={u.id} className="py-3"><p className="whitespace-pre-wrap break-words">{u.body}</p><p className="text-soft text-[13px] mt-1">{ago(u.at)}</p></li>)}</ul> : <Empty title="No updates from the creator yet" />}</div>}
              {tab === "dividends" && <><p className="text-soft text-[14px] mb-3">{amount(toNum(t.state.dividendsPaid))} {t.quote} paid to holders in total.</p>{t.dividendHistory.length ? <Table head={["Event", "Amount", "Account", "Time", "Transaction"]} rows={t.dividendHistory.map((d) => [d.kind === "distributed" ? "Paid to holders" : "Claimed", `${amount(toNum(d.amount))} ${t.quote}`, d.account ? <Addr key="a" a={d.account} you={address} /> : "All holders", ago(d.at), <Tx key="t" hash={d.txHash} />])} /> : <Empty title="No dividends yet">Tax is collected on pool trades after graduation and paid out on later sells.</Empty>}</>}
            </div>
          </section>
          <section className="card p-4 grid gap-4">
            <div><h2 className="text-[17px] mb-1">About {t.name}</h2><p className="whitespace-pre-wrap break-words max-w-[68ch]">{t.description || "The creator has not added a description."}</p>{t.website && <a className="link inline-block mt-2 break-all" href={t.website} target="_blank" rel="noreferrer nofollow ugc">{t.website}</a>}</div>
            <dl className="grid gap-2.5 text-[14px]">
              {t.kind === "taxed" && <Line k="Tax after graduation">{t.buyTaxBps / 100}% on buys, {t.sellTaxBps / 100}% on sells. {100 - cfg.platformTaxBps / 100}% of it is paid to holders in {t.quote} and {cfg.platformTaxBps / 100}% goes to the platform.</Line>}
              {t.kind === "fair" && <Line k="Wallet limit">{t.state.maxShares ? `${t.state.maxShares} of 1,000 shares` : "None"}</Line>}
              <Line k="Trading fee">{t.graduated ? "0.3%, kept in the pool" : "1% until graduation: 0.30% to the creator, 0.70% to the platform"}</Line>
              <Line k="Creator"><Addr a={t.creator} you={address} /></Line>
              <Line k="Token address"><span className="font-mono text-[13px] break-all">{t.address}</span> <Copy text={t.address} label="Copy token address" /></Line>
              <Line k="Permit"><span className="font-mono text-[13px] break-all">{t.permit.id}</span></Line>
              <Line k="Launch transaction"><Tx hash={t.permit.txHash} /></Line>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
/** Price change and range over the last 24 hours, or since launch for newer tokens. */
function dayRange(t: TokenDetail) {
  if (!t.series.length) return null;
  const from = Date.now() - 864e5, before = t.series.findLast((x) => x.t <= from), inside = t.series.filter((x) => x.t > from);
  const start = before ?? t.series[0], all = [start.p, ...inside.map((x) => x.p), t.price];
  return { change: (t.price / start.p - 1) * 100, lo: Math.min(...all), hi: Math.max(...all), label: before ? "in 24h" : "since first trade" };
}
const Line = ({ k, children }: { k: string; children: React.ReactNode }) => <div className="grid sm:grid-cols-[160px_1fr] gap-x-4"><dt className="text-soft">{k}</dt><dd className="min-w-0">{children}</dd></div>;
function Table({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  const [all, setAll] = useState(false);
  return <><div className="overflow-x-auto"><table className="w-full text-[14px] whitespace-nowrap"><thead><tr>{head.map((h) => <th key={h} className="text-left font-medium text-soft py-2 pr-5">{h}</th>)}</tr></thead><tbody>{(all ? rows : rows.slice(0, 12)).map((r, i) => <tr key={i} className="border-t border-line">{r.map((c, j) => <td key={j} className="py-2 pr-5">{c}</td>)}</tr>)}</tbody></table></div>{rows.length > 12 && !all && <button className="btn btn-quiet btn-small mt-3" onClick={() => setAll(true)}>Show {rows.length - 12} more</button>}</>;
}
