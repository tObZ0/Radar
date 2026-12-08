"use client";
import Link from "next/link";
import { ArrowUpRight, Bell } from "lucide-react";
import { useApi } from "@/lib/client/api";
import type { NetworkInfo } from "@/lib/client/types";
import { WalletSearch } from "@/components/dna/wallet-search";
import { DemoWallets } from "@/components/dna/demo-wallets";
import { AddressLink, NetworkTag, walletHref } from "@/components/dna/bits";
import { Badge, Empty, Panel, PanelHeader, Skeleton } from "@/components/ui/primitives";
import { labelText } from "@/lib/client/labels";
import { cn, fmtDuration, fmtNum, fmtPct, fmtUsd, pnlClass, timeAgo } from "@/lib/utils";

type Ref = { network: string; address: string; dataMode: "LIVE" | "DEMO" };
interface Overview {
  recent: (Ref & { labels: string[]; realizedPnl: number | null; winRate: number | null; totalTxs: number; scores: { profitability: number | null; earlyEntry: number | null; activity: number | null }; updatedAt: string })[];
  trending: (Ref & { hash: string; side: "buy" | "sell"; symbol: string; usd: number | null; timestamp: number; pnl: number | null })[];
  accumulation: (Ref & { symbol: string; buys: number; recentBuys: number; costUsd: number | null; unrealized: number | null; lastBuy: number | null })[];
  early: (Ref & { score: number | null; confidence: string; hits: number; evaluated: number; best: { symbol: string; change: number | null; ageDays: number | null } | null })[];
  alerts: { id: string; kind: string; title: string; severity: string; network: string; address: string; createdAt: string; readAt: string | null }[];
  networks: (NetworkInfo & { profiles: number; swaps: number; txs: number; lastAnalysis: string | null })[];
  jobs24h: Record<string, number>;
  totals: { profiles: number; live: number };
}

const DemoDot = ({ r }: { r: Ref }) => (r.dataMode === "DEMO" ? <span className="rounded-[3px] border border-demo/30 px-1 text-[9.5px] font-medium text-demo">DEMO</span> : null);

export default function OverviewPage() {
  const { data: d, isLoading } = useApi<Overview>(["overview"], "/api/overview", { refetchInterval: 30_000 });
  return (
    <div className="space-y-4">
      <section className="panel dot-grid relative overflow-hidden px-6 py-7">
        <div className="max-w-3xl">
          <div className="label-caps text-accent">On-chain behavioral intelligence</div>
          <h1 className="mt-2 text-[24px] font-semibold leading-tight tracking-tight text-fg">What does this wallet&apos;s behaviour tell us about how it trades?</h1>
          <p className="mt-2 max-w-2xl text-[13px] text-muted">
            Wallet DNA reconstructs trades, positions and PnL from public transaction history, then scores timing, discipline and consistency. Every conclusion links back to the transactions behind it. Past behaviour, not predictions.
          </p>
          <WalletSearch autoFocus className="mt-5 max-w-2xl" />
          <div className="mt-4">
            <DemoWallets />
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-4">
        {[
          ["Profiles analysed", fmtNum(d?.totals.profiles), d ? `${d.totals.live} live · ${d.totals.profiles - d.totals.live} demo` : ""],
          ["Analyses, 24h", fmtNum(d ? Object.values(d.jobs24h).reduce((a, b) => a + b, 0) : null), d ? `${d.jobs24h.COMPLETE ?? 0} complete · ${d.jobs24h.FAILED ?? 0} failed` : ""],
          ["Networks live", fmtNum(d?.networks.filter((n) => n.status === "live").length), d ? `${d.networks.filter((n) => n.status === "unconfigured").length} need a provider key` : ""],
          ["Unread alerts", fmtNum(d?.alerts.filter((a) => !a.readAt).length), "from your watchlist"],
        ].map(([k, v, s]) => (
          <div key={k} className="bg-panel px-4 py-3">
            <div className="label-caps">{k}</div>
            <div className="num mt-1 text-[20px] font-medium">{isLoading ? <Skeleton className="h-6 w-12" /> : v}</div>
            <div className="mt-0.5 text-[11px] text-muted">{s}</div>
          </div>
        ))}
      </div>
      <p className="-mt-2 text-[11px] text-faint">Overview covers wallets profiled on this instance, not entire chains.</p>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Panel>
          <PanelHeader title="Recently analysed wallets" right={<Link href="/explorer" className="text-xs text-muted hover:text-fg">Explorer →</Link>} />
          {!d?.recent.length ? (
            <Empty title="No wallets analysed yet">Search a wallet above, or open a demo wallet.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {d.recent.map((r) => (
                <li key={`${r.network}:${r.address}`}>
                  <Link href={walletHref(r.network, r.address)} className="flex items-center gap-3 px-4 py-2.5 hover:bg-hover/40">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="mono text-[12.5px] text-fg">{r.address.slice(0, 10)}…{r.address.slice(-4)}</span>
                        <DemoDot r={r} />
                        <NetworkTag slug={r.network} />
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {r.labels.slice(0, 3).map((l) => (
                          <Badge key={l} tone={l === "smart-money-candidate" ? "violet" : "neutral"}>
                            {labelText(l)}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <div className="hidden w-24 text-right sm:block">
                      <div className={cn("num text-[13px]", pnlClass(r.realizedPnl))}>{fmtUsd(r.realizedPnl, { sign: true })}</div>
                      <div className="text-[10.5px] text-muted">realized</div>
                    </div>
                    <div className="hidden w-16 text-right sm:block">
                      <div className="num text-[13px]">{fmtPct(r.winRate)}</div>
                      <div className="text-[10.5px] text-muted">win rate</div>
                    </div>
                    <div className="w-20 text-right text-[11px] text-faint">{timeAgo(r.updatedAt)}</div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel>
          <PanelHeader title="Latest alerts" right={<Link href="/alerts" className="text-xs text-muted hover:text-fg">All alerts →</Link>} />
          {!d?.alerts.length ? (
            <Empty icon={<Bell />} title="No alerts yet">
              Watch a wallet to get alerts on new token buys, large transactions, disposals, new counterparties and behaviour changes.
            </Empty>
          ) : (
            <ul className="divide-y divide-line">
              {d.alerts.map((a) => (
                <li key={a.id} className="flex items-start gap-2.5 px-4 py-2.5">
                  <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", a.severity === "high" ? "bg-down" : a.severity === "notable" ? "bg-warn" : "bg-accent")} />
                  <div className="min-w-0 flex-1">
                    <p className={cn("truncate text-[12.5px]", a.readAt ? "text-fg-2" : "text-fg")}>{a.title}</p>
                    <p className="text-[11px] text-muted">
                      <AddressLink network={a.network} address={a.address} className="text-[11px]" /> · {timeAgo(a.createdAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel>
          <PanelHeader title="Trending activity" subtitle="Latest trades by profiled wallets" />
          {!d?.trending.length ? (
            <p className="px-4 py-8 text-center text-xs text-muted">No trades yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {d.trending.slice(0, 10).map((t) => (
                <li key={t.hash + t.side + t.symbol} className="flex items-center gap-2.5 px-4 py-2 text-[12.5px]">
                  <span className="size-1.5 rounded-full" style={{ background: t.side === "buy" ? "#338ced" : "#e76624" }} />
                  <span className="w-7 text-[11px] text-muted">{t.side}</span>
                  <span className="w-16 truncate font-medium text-fg">{t.symbol}</span>
                  <AddressLink network={t.network} address={t.address} chars={4} className="text-[11px]" />
                  <DemoDot r={t} />
                  <span className="num ml-auto text-fg-2">{fmtUsd(t.usd)}</span>
                  <span className="w-14 text-right text-[10.5px] text-faint">{timeAgo(t.timestamp)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel>
          <PanelHeader title="Accumulation" subtitle="Open positions with buys in the last 30 days" />
          {!d?.accumulation.length ? (
            <p className="px-4 py-8 text-center text-xs text-muted">No recent accumulation among profiled wallets.</p>
          ) : (
            <ul className="divide-y divide-line">
              {d.accumulation.map((a) => (
                <li key={a.address + a.symbol} className="flex items-center gap-2.5 px-4 py-2 text-[12.5px]">
                  <span className="w-16 truncate font-medium text-fg">{a.symbol}</span>
                  <AddressLink network={a.network} address={a.address} chars={4} className="text-[11px]" />
                  <DemoDot r={a} />
                  <span className="ml-auto text-[11px] text-muted">
                    {a.recentBuys} buy{a.recentBuys > 1 ? "s" : ""} · {a.buys} total
                  </span>
                  <span className="num w-16 text-right text-fg-2">{fmtUsd(a.costUsd)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel>
          <PanelHeader title="Early-entry discoveries" subtitle="Highest Early Entry scores (≥ 5 evaluated entries)" right={<Link href="/scanner" className="text-xs text-muted hover:text-fg">Scanner →</Link>} />
          {!d?.early.length ? (
            <p className="px-4 py-8 text-center text-xs text-muted">No wallet has enough evaluated entries yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {d.early.map((e) => (
                <li key={e.address}>
                  <Link href={walletHref(e.network, e.address)} className="flex items-center gap-2.5 px-4 py-2 text-[12.5px] hover:bg-hover/40">
                    <span className="num w-7 text-[14px] font-semibold text-fg">{e.score ?? "—"}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="mono text-[11.5px] text-fg-2">{e.address.slice(0, 8)}…</span>
                        <DemoDot r={e} />
                      </div>
                      <div className="text-[10.5px] text-muted">
                        {e.hits}/{e.evaluated} hits · {e.confidence} conf.
                      </div>
                    </div>
                    {e.best ? (
                      <div className="text-right text-[11px]">
                        <div className="text-fg-2">
                          {e.best.symbol} <span className="num text-up">{fmtPct(e.best.change, 0, true)}</span>
                        </div>
                        <div className="text-faint">entered at {fmtDuration(e.best.ageDays === null ? null : e.best.ageDays * 86400)} old</div>
                      </div>
                    ) : null}
                    <ArrowUpRight className="size-3 text-faint" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel>
        <PanelHeader title="Networks" subtitle="Provider status and profiles per network" />
        <div className="grid grid-cols-1 gap-px bg-line sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {(d?.networks ?? []).map((n) => (
            <div key={n.slug} className="bg-panel px-4 py-3">
              <div className="flex items-center justify-between">
                <NetworkTag slug={n.slug} name={n.name} className="text-[12.5px] text-fg" />
                <Badge tone={n.status === "live" ? "up" : n.status === "demo" ? "demo" : "neutral"}>{n.status === "unconfigured" ? "no provider" : n.status}</Badge>
              </div>
              <div className="mt-2 flex gap-4 text-[11px] text-muted">
                <span>
                  <span className="num text-fg-2">{n.profiles}</span> profiles
                </span>
                <span>
                  <span className="num text-fg-2">{fmtNum(n.swaps)}</span> swaps
                </span>
              </div>
              <div className="mt-1 truncate text-[10.5px] text-faint" title={n.historyProviders.join(", ")}>
                history: {n.historyProviders.join(", ") || "none"} · prices: {n.priceProvider ?? "none"}
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
