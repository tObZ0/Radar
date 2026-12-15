"use client";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import * as Tabs from "@radix-ui/react-tabs";
import { ArrowRight, Pause, Play, RotateCcw } from "lucide-react";
import type { ActorLabel, ReplayEvent, ReplayReport } from "@radar/core";
import { parseAddress } from "@radar/chains";
import { api, qs } from "@/lib/client/api";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Address, TxLink } from "@/components/radar/address";
import { ChainSelect } from "@/components/radar/chain-select";
import { useNetwork } from "@/components/radar/network";
import { ErrorState, Spinner } from "@/components/radar/states";
import { Trace, type TraceMarker } from "@/components/radar/replay/replay-chart";
import { cn, fmtDate, fmtNum, fmtPct } from "@/lib/utils";

const WINDOWS = [
  { v: "1", label: "1 hour" },
  { v: "6", label: "6 hours" },
  { v: "24", label: "24 hours" },
  { v: "72", label: "3 days" },
] as const;
const SPEEDS = [1, 2, 4] as const;
const TICK_MS = 140;

/** Quote-denominated prices span many orders of magnitude; keep 4 significant digits. */
const fmtQ = (v: number) => (v === 0 ? "0" : Math.abs(v) >= 1000 ? fmtNum(v, 2) : Math.abs(v) >= 1 ? v.toFixed(2) : String(Number(v.toPrecision(4))));
const fmtElapsed = (s: number) => (s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h ${Math.round((s % 3600) / 60)}m` : `${Math.floor(s / 86400)}d ${Math.round((s % 86400) / 3600)}h`);

const LABEL_TEXT: Record<ActorLabel, string> = {
  deployer: "deployer",
  owner: "owner",
  "liquidity-provider": "seeded the pool",
  "pre-launch-recipient": "pre-launch wallet",
  sniper: "sniper",
  "token-contract": "token contract",
};

const EVENT_TEXT: Record<ReplayEvent["kind"], string> = {
  deploy: "Deployed",
  supply_mint: "Minted",
  supply_burn: "Burned",
  liquidity_add: "Added liquidity",
  liquidity_remove: "Removed liquidity",
  buy: "Bought",
  sell: "Sold",
  insider_transfer: "Insider transfer",
  ownership: "Ownership",
};

function Tags({ labels }: { labels: ActorLabel[] }) {
  const shown = labels.filter((l) => l !== "token-contract" || labels.length === 1);
  if (!shown.length) return null;
  return <span className="text-xs text-muted">{shown.map((l) => LABEL_TEXT[l]).join(" · ")}</span>;
}

function useIsSmall() {
  const [small, setSmall] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const on = () => setSmall(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return small;
}

/* ------------------------------------------------------------------------- */

function usePlayback(n: number) {
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setFrame((f) => Math.min(n - 1, f + 1)), TICK_MS / speed);
    return () => clearInterval(id);
  }, [playing, speed, n]);
  useEffect(() => {
    if (playing && frame >= n - 1) setPlaying(false);
  }, [frame, n, playing]);
  const seek = useCallback((f: number) => setFrame(Math.max(0, Math.min(n - 1, f))), [n]);
  const toggle = useCallback(() => {
    setPlaying((p) => {
      if (!p && frame >= n - 1) setFrame(0);
      return !p;
    });
  }, [frame, n]);
  return { frame, seek, playing, setPlaying, toggle, speed, setSpeed };
}

function Figure({ label, children, tone }: { label: string; children: React.ReactNode; tone?: "down" | "up" }) {
  return (
    <div className="min-w-0">
      <dd className={cn("text-xl font-medium tracking-tight sm:text-2xl", tone === "down" && "text-danger", tone === "up" && "text-ok")}>{children}</dd>
      <dt className="mt-0.5 text-xs text-muted">{label}</dt>
    </div>
  );
}

function Replay({ r, chain }: { r: ReplayReport; chain: string }) {
  const n = r.frames.length;
  const pb = usePlayback(n);
  const small = useIsSmall();
  const [hover, setHover] = useState<number | null>(null);
  const [poolIdx, setPoolIdx] = useState<number | null>(r.primaryPool);
  const pool = poolIdx != null ? r.pools[poolIdx] : undefined;
  const quote = pool?.quoteSymbol ?? "";
  const sym = r.token.symbol ?? "token";
  const f = r.frames[pb.frame]!;
  const seekTo = (frame: number) => {
    pb.setPlaying(false);
    pb.seek(frame);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, select, textarea, button, a, [role=tab]")) return;
      if (e.key === " ") {
        e.preventDefault();
        pb.toggle();
      } else if (e.key === "ArrowRight") pb.seek(pb.frame + 1);
      else if (e.key === "ArrowLeft") pb.seek(pb.frame - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pb]);

  const price = useMemo(() => r.frames.map((x) => (poolIdx != null ? x.pools[poolIdx]!.price : null)), [r.frames, poolIdx]);
  const liquidity = useMemo(() => r.frames.map((x) => (poolIdx != null ? x.pools[poolIdx]!.liquidityQuote : null)), [r.frames, poolIdx]);
  const holders = useMemo(() => r.frames.map((x) => x.holders), [r.frames]);
  const markers: TraceMarker[] = r.moments.map((m, i) => ({ n: i + 1, frame: m.frame, severity: m.severity, title: m.title }));
  const redFrom = r.moments.find((m) => m.severity === "critical")?.frame ?? null;

  const passed = r.moments.filter((m) => m.frame <= pb.frame);
  const latest = passed.at(-1);
  const latestN = latest ? r.moments.indexOf(latest) + 1 : null;
  const t0 = r.frames[0]!.timestamp;
  const elapsed = (i: number) => {
    const t = r.frames[i]!.timestamp;
    return t != null && t0 != null ? fmtElapsed(t - t0) : null;
  };
  const curPrice = price[pb.frame];
  const peakSoFar = Math.max(0, ...price.slice(0, pb.frame + 1).filter((v): v is number => v != null));
  const vsPeak = curPrice != null && peakSoFar > 0 ? curPrice / peakSoFar - 1 : null;
  const curLiq = liquidity[pb.frame];
  const [allTrades, setAllTrades] = useState(false);
  const feedAll = useMemo(() => r.events.filter((e) => e.frame <= pb.frame).reverse(), [r.events, pb.frame]);
  const feed = allTrades ? feedAll.slice(0, 300) : feedAll.slice(0, 12);
  const critical = r.verdict.severity === "critical";

  return (
    <div data-testid="replay-player">
      {/* verdict: one sentence */}
      <p className="max-w-3xl text-[15px] leading-relaxed" data-testid="replay-verdict">
        <span className={cn("mr-2 inline-block size-2 -translate-y-px rounded-full", critical ? "bg-danger" : r.verdict.severity === "warn" ? "bg-warn" : "bg-muted")} aria-hidden />
        <span className={cn("font-semibold", critical && "text-danger")}>{r.verdict.title}.</span> <span className="text-muted">{r.verdict.summary}</span>
      </p>

      {/* the moment at the playhead, as a headline */}
      <section className="mt-12 min-h-[132px] sm:min-h-[120px]" aria-live="polite" data-testid="replay-now">
        <div className="num text-xs text-muted">
          {latestN ? `${latestN} of ${r.moments.length}` : "Start"} · block {f.toBlock.toLocaleString()}
          {elapsed(pb.frame) ? ` · ${elapsed(pb.frame)} in` : ""}
        </div>
        <h2 className={cn("mt-2 text-3xl font-light tracking-tight sm:text-4xl", latest?.severity === "critical" && "text-danger")}>{latest ? latest.title : "Before anything happens"}</h2>
        <p className="mt-2 max-w-2xl text-sm text-muted">{latest ? latest.description : "Press play to watch this token's life unfold, or drag across the line."}</p>
      </section>

      {/* four numbers at the playhead */}
      <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-4 sm:flex sm:flex-wrap sm:gap-x-12">
        <Figure label={`price in ${quote || "quote"}`}>{curPrice != null ? fmtQ(curPrice) : "—"}</Figure>
        <Figure label="from its peak so far" tone={vsPeak != null && vsPeak < -0.005 ? "down" : undefined}>
          {vsPeak != null ? (vsPeak > -0.0005 ? "at peak" : fmtPct(vsPeak, 1)) : "—"}
        </Figure>
        <Figure label={`liquidity in ${quote || "quote"}`}>{curLiq != null ? fmtQ(curLiq) : "—"}</Figure>
        <Figure label="holders">{f.holders ?? "—"}</Figure>
      </dl>

      {/* the line */}
      <div className="mt-8">
        {poolIdx == null ? (
          <p className="py-16 text-center text-sm text-muted">No DEX pool to price this token against, so there is no line to draw.</p>
        ) : (
          <Trace testId="chart-price" label={`${sym} price in ${quote} over the replay`} values={price} playhead={pb.frame} onSeek={seekTo} hover={hover} onHover={setHover} height={small ? 240 : 340} redFrom={redFrom} markers={markers} activeMarker={latestN} format={fmtQ} />
        )}
        {/* thin strips share the line's x-axis; their labels sit inside, top-left */}
        <div className="mt-4 space-y-3">
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-0 z-[1] text-[11px] text-muted">liquidity</span>
            {poolIdx == null ? <div className="h-11" /> : <Trace testId="chart-liquidity" label="Pool liquidity" values={liquidity} playhead={pb.frame} onSeek={seekTo} hover={hover} onHover={setHover} height={44} redFrom={redFrom} format={(v) => `${fmtQ(v)} ${quote}`} fill />}
          </div>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-0 z-[1] text-[11px] text-muted">holders{r.window.startsAtDeployment ? "" : " · needs a replay from deployment"}</span>
            {r.window.startsAtDeployment ? <Trace testId="chart-holders" label="Holders" values={holders} playhead={pb.frame} onSeek={seekTo} hover={hover} onHover={setHover} height={44} redFrom={redFrom} format={(v) => `${Math.round(v)} holders`} fill /> : <div className="h-11 border-b border-border" />}
          </div>
        </div>
      </div>

      {/* transport */}
      <div className="mt-6 flex items-center gap-3 sm:gap-4">
        <button
          type="button"
          onClick={pb.toggle}
          aria-label={pb.playing ? "Pause" : "Play"}
          data-testid="replay-play"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-fg text-bg transition-transform hover:scale-105 active:scale-95"
        >
          {pb.playing ? <Pause className="size-4" fill="currentColor" /> : pb.frame >= n - 1 ? <RotateCcw className="size-4" /> : <Play className="size-4 translate-x-px" fill="currentColor" />}
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(0, n - 1)}
          value={pb.frame}
          onChange={(e) => seekTo(Number(e.target.value))}
          className="replay-range min-w-0 flex-1"
          style={{ ["--p" as string]: `${n <= 1 ? 100 : (pb.frame / (n - 1)) * 100}%` }}
          aria-label="Replay position"
          aria-valuetext={`Frame ${pb.frame + 1} of ${n}, block ${f.toBlock}`}
          data-testid="replay-scrubber"
        />
        <span className="num hidden w-20 shrink-0 text-right text-xs text-muted sm:block">{elapsed(pb.frame) ?? `${pb.frame + 1}/${n}`}</span>
        <div className="flex shrink-0 text-xs" role="group" aria-label="Speed">
          {SPEEDS.map((s) => (
            <button key={s} type="button" onClick={() => pb.setSpeed(s)} aria-pressed={pb.speed === s} className={cn("px-1.5 py-1", pb.speed === s ? "font-semibold text-fg" : "text-muted hover:text-fg")}>
              {s}×
            </button>
          ))}
        </div>
      </div>

      {/* chapters */}
      {r.moments.length > 0 && (
        <ol className="mt-10 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3" data-testid="replay-story">
          {r.moments.map((m, i) => {
            const past = m.frame <= pb.frame;
            const active = latest?.id === m.id;
            const crit = m.severity === "critical";
            return (
              <li key={m.id}>
                <button type="button" onClick={() => seekTo(m.frame)} className={cn("group flex w-full items-baseline gap-3 border-t border-border py-2.5 text-left", !past && "opacity-45")}>
                  <span className={cn("num w-5 shrink-0 text-xs", crit ? "text-danger" : "text-muted", active && "font-semibold")}>{String(i + 1).padStart(2, "0")}</span>
                  <span className={cn("min-w-0 flex-1 text-sm group-hover:underline", active && "font-semibold", crit && "text-danger")}>{m.title}</span>
                  <span className="num shrink-0 text-xs text-muted">{elapsed(m.frame) ?? `#${m.block}`}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {/* details, out of the way */}
      <Tabs.Root defaultValue="trades" className="mt-16">
        <Tabs.List className="flex gap-6 overflow-x-auto border-b border-border text-sm" aria-label="Details">
          {([
            ["trades", "Trades so far"],
            ["buyers", "Early buyers"],
            ["frames", "Data"],
            ["notes", "How this was made"],
          ] as const).map(([v, l]) => (
            <Tabs.Trigger key={v} value={v} className="-mb-px shrink-0 border-b-2 border-transparent pb-2 text-muted hover:text-fg data-[state=active]:border-fg data-[state=active]:text-fg">
              {l}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content value="trades" className="focus:outline-none">
          {!feed.length ? (
            <p className="py-8 text-sm text-muted">Nothing has happened yet at this point in the replay.</p>
          ) : (
            <ul className="divide-y divide-border" data-testid="replay-feed">
              {feed.map((e) => {
                const q = e.pool != null ? r.pools[e.pool]!.quoteSymbol : "";
                const bad = e.kind === "liquidity_remove" || (e.priceImpact != null && e.priceImpact <= -0.3);
                return (
                  <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 py-2.5 text-sm sm:grid-cols-[140px_minmax(0,1fr)_auto]">
                    <span className={cn("font-medium", bad && "text-danger")}>{EVENT_TEXT[e.kind]}</span>
                    <span className="num col-start-2 row-start-1 text-right text-xs text-muted sm:col-start-3">#{e.block.toLocaleString()}</span>
                    <span className="col-span-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-muted sm:col-span-1 sm:col-start-2 sm:row-start-1">
                      {e.actor && <Address address={e.actor} chain={chain} />}
                      <Tags labels={e.labels} />
                      {e.baseAmount != null && (
                        <span className="num text-fg">
                          {fmtNum(e.baseAmount, 2)} {sym}
                        </span>
                      )}
                      {e.quoteAmount != null && (
                        <span className="num">
                          {fmtQ(e.quoteAmount)} {q}
                        </span>
                      )}
                      {e.priceImpact != null && Math.abs(e.priceImpact) >= 0.0005 && (
                        <span className={cn("num", e.priceImpact <= -0.3 && "text-danger")}>
                          price {e.priceImpact > 0 ? "+" : ""}
                          {fmtPct(e.priceImpact, 1)}
                        </span>
                      )}
                      {e.shareOfPool != null && <span className={cn("num", e.shareOfPool >= 0.1 && "text-danger")}>{e.shareOfPool < 0.01 ? "<1%" : fmtPct(e.shareOfPool, 0)} of the pool</span>}
                      <TxLink hash={e.txHash} chain={chain} />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {feedAll.length > feed.length && (
            <button type="button" onClick={() => setAllTrades(true)} className="mt-3 text-sm text-muted underline-offset-4 hover:text-fg hover:underline">
              Show all {Math.min(feedAll.length, 300).toLocaleString()}
            </button>
          )}
          {r.eventsTruncated && <p className="pt-2 text-xs text-muted">Only the first 1,500 notable events are kept.</p>}
        </Tabs.Content>

        <Tabs.Content value="buyers" className="focus:outline-none">
          {!r.earlyBuyers.length ? (
            <p className="py-8 text-sm text-muted">No buys in this window.</p>
          ) : (
            <Table data-testid="replay-buyers">
              <THead>
                <tr>
                  <TH className="pl-0">Wallet</TH>
                  <TH>First buy</TH>
                  <TH className="text-right">Bought</TH>
                  <TH className="text-right">Sold</TH>
                  <TH className="text-right">Held at end</TH>
                  <TH />
                </tr>
              </THead>
              <TBody>
                {r.earlyBuyers.map((b) => (
                  <TR key={b.address}>
                    <TD className="pl-0">
                      <Address address={b.address} chain={chain} />
                    </TD>
                    <TD className="num text-xs text-muted">{b.blocksAfterLaunch != null ? `${b.blocksAfterLaunch} block${b.blocksAfterLaunch === 1 ? "" : "s"} after launch` : `#${b.firstBuyBlock.toLocaleString()}`}</TD>
                    <TD className="num text-right">{fmtNum(b.bought, 2)}</TD>
                    <TD className="num text-right">{b.sold > 0 ? fmtPct(b.soldShare, 0) : <span className="text-muted">—</span>}</TD>
                    <TD className="num text-right">{b.balanceAtEnd != null ? fmtNum(b.balanceAtEnd, 2) : <span className="text-muted">—</span>}</TD>
                    <TD>
                      <Tags labels={b.labels} />
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Tabs.Content>

        <Tabs.Content value="frames" className="max-h-[480px] overflow-y-auto focus:outline-none">
          <Table>
            <THead>
              <tr>
                <TH className="pl-0">Blocks</TH>
                <TH>Time</TH>
                <TH className="text-right">Price ({quote})</TH>
                <TH className="text-right">Liquidity ({quote})</TH>
                <TH className="text-right">Holders</TH>
                <TH className="text-right">Top 10</TH>
                <TH className="text-right">Buys</TH>
                <TH className="text-right">Sells</TH>
              </tr>
            </THead>
            <TBody>
              {r.frames.map((x) => {
                const p = poolIdx != null ? x.pools[poolIdx]! : null;
                return (
                  <TR key={x.index} className={cn(x.index === pb.frame && "bg-surface-2")}>
                    <TD className="num pl-0 text-xs">{x.fromBlock === x.toBlock ? x.toBlock : `${x.fromBlock}–${x.toBlock}`}</TD>
                    <TD className="text-xs text-muted">{x.timestamp ? fmtDate(x.timestamp) : "—"}</TD>
                    <TD className="num text-right">{p?.price != null ? fmtQ(p.price) : "—"}</TD>
                    <TD className="num text-right">{p?.liquidityQuote != null ? fmtQ(p.liquidityQuote) : "—"}</TD>
                    <TD className="num text-right">{x.holders ?? "—"}</TD>
                    <TD className="num text-right">{x.top10Share != null ? fmtPct(x.top10Share, 1) : "—"}</TD>
                    <TD className="num text-right">{x.buys}</TD>
                    <TD className="num text-right">{x.sells}</TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </Tabs.Content>

        <Tabs.Content value="notes" className="max-w-3xl space-y-4 py-4 text-sm text-muted focus:outline-none">
          <p>
            Blocks {r.window.fromBlock.toLocaleString()} to {r.window.toBlock.toLocaleString()} on {r.chain.name}, {r.window.blocksPerFrame.toLocaleString()} block{r.window.blocksPerFrame === 1 ? "" : "s"} per step.
            {r.deployment.available
              ? ` Deployed at block ${r.deployment.value.block.toLocaleString()} (found via ${r.deployment.source}).`
              : ` ${r.deployment.reason}.`}
            {r.window.clamped && " The window was shortened to stay inside the RPC request budget."}
          </p>
          {r.pools.length > 0 && (
            <p>
              Priced against{" "}
              {r.pools.length > 1 ? (
                <select aria-label="Pool" value={poolIdx ?? ""} onChange={(e) => setPoolIdx(Number(e.target.value))} className="rounded border border-border bg-bg px-1 py-0.5 text-fg">
                  {r.pools.map((p, i) => (
                    <option key={p.address} value={i}>
                      {sym}/{p.quoteSymbol} on {p.dexName}
                      {p.fee ? ` ${p.fee / 10000}%` : ""} ({p.swaps} swaps)
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-fg">
                  {sym}/{pool?.quoteSymbol} on {pool?.dexName}
                </span>
              )}
              {pool && (
                <>
                  , pool <Address address={pool.address} chain={chain} kind="pool" />
                </>
              )}
              .
            </p>
          )}
          <p>{r.verdict.disclaimer}</p>
          <ul className="list-disc space-y-1 pl-4">
            {[...r.sources, ...r.limitations].map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}

/* ------------------------------------------------------------------------- */

function ReplayForm({ chain, address, onSubmit }: { chain: string; address: string; onSubmit: (chain: string, address: string) => void }) {
  const net = useNetwork();
  const [slug, setSlug] = useState(chain || net.chain.slug);
  const [value, setValue] = useState(address);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setValue(address), [address]);
  useEffect(() => {
    if (!chain) setSlug(net.chain.slug);
  }, [chain, net.chain.slug]);
  return (
    <form
      data-testid="replay-scan"
      className="mt-8"
      onSubmit={(e) => {
        e.preventDefault();
        const a = parseAddress(value);
        if (!a) {
          setError(/^0x[0-9a-fA-F]{40}$/.test(value.trim()) ? "Checksum is invalid — check the address for typos." : "Enter a valid EVM address (0x followed by 40 hex characters).");
          return;
        }
        setError(null);
        net.setChain(slug);
        onSubmit(slug, a);
      }}
    >
      <div className="flex flex-col gap-3 border-b border-fg/20 pb-2 focus-within:border-fg sm:flex-row sm:items-center">
        <input
          aria-label="Address"
          aria-invalid={!!error}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Paste a token address"
          spellCheck={false}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent font-mono text-base outline-none placeholder:font-sans placeholder:text-muted/70 focus-visible:outline-none sm:text-lg"
        />
        <div className="flex items-center gap-3">
          <ChainSelect value={slug} onChange={setSlug} className="h-8 min-w-0 flex-1 border-transparent bg-transparent text-muted hover:text-fg sm:w-44 sm:flex-none" />
          <button type="submit" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-fg px-4 text-sm font-medium text-bg hover:opacity-90">
            Replay <ArrowRight className="size-4" />
          </button>
        </div>
      </div>
      {error && (
        <p className="mt-2 text-xs text-danger" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const chain = sp.get("chain") ?? "";
  const address = sp.get("address") ?? "";
  const windowH = (WINDOWS.find((w) => w.v === sp.get("window"))?.v ?? "24") as (typeof WINDOWS)[number]["v"];
  const anchor = sp.get("anchor") === "latest" ? "latest" : "deploy";
  // Navigations commit asynchronously: build on the last requested query, not this render's params,
  // so two quick clicks (window, then start) don't overwrite each other.
  const pending = useRef<Record<string, string> | null>(null);
  useEffect(() => {
    pending.current = null;
  }, [sp]);
  const go = (o: Partial<{ chain: string; address: string; window: string; anchor: string }>) => {
    const next = { ...(pending.current ?? { chain, address, window: windowH, anchor }), ...o };
    pending.current = next;
    router.push(`/app/replay${qs(next)}`);
  };
  const q = useQuery({
    queryKey: ["replay", chain, address, windowH, anchor],
    queryFn: async () => (await api.get<ReplayReport>(`/api/replay/${chain}/${address}${qs({ window: windowH, anchor })}`)).data,
    enabled: !!chain && !!address,
    staleTime: 120_000,
    retry: false,
  });
  const choice = (active: boolean) => cn("rounded-full px-2.5 py-1 transition-colors", active ? "bg-fg text-bg" : "text-muted hover:text-fg");

  return (
    <div className="mx-auto max-w-[1100px] pb-16 pt-2 sm:pt-6">
      <header>
        <div className="flex items-center justify-between gap-4">
          <span className="text-xs font-medium uppercase tracking-[0.2em] text-muted">Rug Replay</span>
          {q.data && (
            <Link href={`/app/token/${chain}/${address}`} className="text-xs text-muted hover:text-fg">
              Full token report →
            </Link>
          )}
        </div>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">
          {q.data ? (
            <>
              {q.data.token.name ?? "Unnamed token"} <span className="font-light text-muted">{q.data.token.symbol}</span>
            </>
          ) : (
            "Rug Replay"
          )}
        </h1>
        {!q.data && <p className="mt-3 max-w-xl text-base text-muted">Watch a token&apos;s whole life play back, block by block, from the moment it was deployed.</p>}
        <ReplayForm chain={chain} address={address} onSubmit={(c, a) => go({ chain: c, address: a })} />
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          <div className="flex items-center gap-1" role="group" aria-label="Window length">
            {WINDOWS.map((w) => (
              <button key={w.v} type="button" aria-pressed={windowH === w.v} onClick={() => go({ window: w.v })} className={choice(windowH === w.v)}>
                {w.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1" role="group" aria-label="Window anchor">
            {[
              { v: "deploy", label: "From deployment" },
              { v: "latest", label: "Most recent" },
            ].map((a) => (
              <button key={a.v} type="button" aria-pressed={anchor === a.v} onClick={() => go({ anchor: a.v })} className={choice(anchor === a.v)}>
                {a.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="mt-14">
        {!address ? (
          <p className="max-w-xl text-sm text-muted">
            Best for tokens younger than a few days. For older ones, pick &ldquo;Most recent&rdquo;. RADAR reads every transfer and pool event, marks the moments that matter, and names the pattern. Nothing is estimated.
          </p>
        ) : q.isLoading ? (
          <Spinner label="Reading every block's logs… this can take up to a minute on public RPCs." />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : (
          <Replay key={`${chain}:${address}:${windowH}:${anchor}`} r={q.data!} chain={chain} />
        )}
      </div>
    </div>
  );
}

export default function ReplayPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <Inner />
    </Suspense>
  );
}
