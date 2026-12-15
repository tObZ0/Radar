"use client";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronLeft, ChevronRight, Info, OctagonAlert, Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import type { ActorLabel, ReplayEvent, ReplayMoment, ReplayReport } from "@radar/core";
import { api, qs } from "@/lib/client/api";
import { PageHeader } from "@/components/radar/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { AddressForm } from "@/components/radar/address-form";
import { Address, TxLink } from "@/components/radar/address";
import { EmptyState, ErrorState, Spinner, Stat } from "@/components/radar/states";
import { ReplayChart, type ChartMarker } from "@/components/radar/replay/replay-chart";
import { cn, fmtDate, fmtNum, fmtPct } from "@/lib/utils";

const WINDOWS = [
  { v: "1", label: "1h" },
  { v: "6", label: "6h" },
  { v: "24", label: "24h" },
  { v: "72", label: "72h" },
] as const;
const SPEEDS = [1, 2, 4] as const;
const TICK_MS = 140;

/** Quote-denominated prices span many orders of magnitude; keep 4 significant digits. */
const fmtQ = (v: number) => (v === 0 ? "0" : Math.abs(v) >= 1000 ? fmtNum(v, 2) : Math.abs(v) >= 1 ? v.toFixed(2) : String(Number(v.toPrecision(4))));
const fmtAxis = (v: number) => (v === 0 ? "0" : Math.abs(v) >= 1000 ? fmtNum(v, 1) : String(Number(v.toPrecision(2))));

const LABEL_TEXT: Record<ActorLabel, string> = {
  deployer: "Deployer",
  owner: "Owner",
  "liquidity-provider": "LP",
  "pre-launch-recipient": "Pre-launch",
  sniper: "Sniper",
  "token-contract": "Token contract",
};

function SeverityIcon({ s, className }: { s: ReplayMoment["severity"]; className?: string }) {
  if (s === "critical") return <OctagonAlert className={cn("size-4 text-danger", className)} aria-label="Critical" />;
  if (s === "warn") return <AlertTriangle className={cn("size-4 text-warn", className)} aria-label="Warning" />;
  return <Info className={cn("size-4 text-muted", className)} aria-label="Info" />;
}

const severityTone = (s: ReplayMoment["severity"]) => (s === "critical" ? "danger" : s === "warn" ? "warn" : "neutral") as "danger" | "warn" | "neutral";

function Labels({ labels }: { labels: ActorLabel[] }) {
  const shown = labels.filter((l) => l !== "token-contract" || labels.length === 1);
  if (!shown.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {shown.map((l) => (
        <Badge key={l} tone={l === "sniper" ? "info" : l === "token-contract" ? "neutral" : "warn"}>
          {LABEL_TEXT[l]}
        </Badge>
      ))}
    </span>
  );
}

const EVENT_TEXT: Record<ReplayEvent["kind"], { label: string; tone: "green" | "neutral" | "info" | "danger" | "warn" }> = {
  deploy: { label: "Deploy", tone: "neutral" },
  supply_mint: { label: "Mint", tone: "warn" },
  supply_burn: { label: "Burn", tone: "neutral" },
  liquidity_add: { label: "Add liquidity", tone: "info" },
  liquidity_remove: { label: "Remove liquidity", tone: "danger" },
  buy: { label: "Buy", tone: "green" },
  sell: { label: "Sell", tone: "neutral" },
  insider_transfer: { label: "Insider transfer", tone: "warn" },
  ownership: { label: "Ownership", tone: "neutral" },
};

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

function Replay({ r, chain }: { r: ReplayReport; chain: string }) {
  const n = r.frames.length;
  const pb = usePlayback(n);
  const [hover, setHover] = useState<number | null>(null);
  const [poolIdx, setPoolIdx] = useState<number | null>(r.primaryPool);
  const pool = poolIdx != null ? r.pools[poolIdx] : undefined;
  const sym = r.token.symbol ?? "token";
  const f = r.frames[pb.frame]!;
  const shown = hover ?? pb.frame;

  // keyboard: space toggles, arrows step
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, select, textarea, button, a")) return;
      if (e.key === " ") {
        e.preventDefault();
        pb.toggle();
      } else if (e.key === "ArrowRight") pb.seek(pb.frame + 1);
      else if (e.key === "ArrowLeft") pb.seek(pb.frame - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pb]);

  const priceSeries = useMemo(() => r.frames.map((x) => (poolIdx != null ? x.pools[poolIdx]!.price : null)), [r.frames, poolIdx]);
  const liqSeries = useMemo(() => r.frames.map((x) => (poolIdx != null ? x.pools[poolIdx]!.liquidityQuote : null)), [r.frames, poolIdx]);
  const holderSeries = useMemo(() => r.frames.map((x) => x.holders), [r.frames]);
  const markers: ChartMarker[] = r.moments.map((m) => ({ frame: m.frame, severity: m.severity, title: m.title }));
  const hasTime = r.frames.every((x) => x.timestamp != null);
  const frameLabel = (i: number) => {
    const fr = r.frames[i]!;
    return hasTime ? fmtDate(fr.timestamp!) : `#${fr.toBlock.toLocaleString()}`;
  };
  const xTicks = useMemo(() => {
    if (n < 2) return [{ index: 0, text: frameLabel(0) }];
    const t0 = r.frames[0]!.timestamp;
    const tick = (i: number) => {
      const fr = r.frames[i]!;
      if (hasTime && t0 != null) {
        const s = fr.timestamp! - t0;
        return { index: i, text: s < 3600 ? `+${Math.round(s / 60)}m` : `+${(s / 3600).toFixed(s < 36000 ? 1 : 0)}h` };
      }
      return { index: i, text: `#${fr.toBlock.toLocaleString()}` };
    };
    return [0, Math.round((n - 1) / 3), Math.round((2 * (n - 1)) / 3), n - 1].map(tick);
  }, [r.frames, n, hasTime]);

  const firstPrice = priceSeries.find((v) => v != null) ?? null;
  const peakSoFar = Math.max(0, ...priceSeries.slice(0, pb.frame + 1).filter((v): v is number => v != null));
  const curPrice = priceSeries[pb.frame];
  const cumulative = useMemo(() => {
    let b = 0;
    let s = 0;
    return r.frames.map((x) => ({ buys: (b += x.buys), sells: (s += x.sells) }));
  }, [r.frames]);
  const passed = r.moments.filter((m) => m.frame <= pb.frame);
  const latest = passed.at(-1);
  const nextMoment = r.moments.find((m) => m.frame > pb.frame);
  const feed = useMemo(() => r.events.filter((e) => e.frame <= pb.frame).slice(-40).reverse(), [r.events, pb.frame]);
  const evidence = new Set(r.verdict.evidence);
  const quote = pool?.quoteSymbol ?? "";

  return (
    <>
      {/* verdict */}
      <Card className={cn("mb-4", r.verdict.severity === "critical" ? "border-danger/40" : r.verdict.severity === "warn" ? "border-warn/40" : "")} data-testid="replay-verdict">
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <SeverityIcon s={r.verdict.severity} className="mt-0.5 size-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold">{r.verdict.title}</h2>
              <Badge tone={severityTone(r.verdict.severity)}>{r.verdict.severity === "critical" ? "Critical pattern" : r.verdict.severity === "warn" ? "Warning" : "Info"}</Badge>
            </div>
            <p className="mt-1 text-sm">{r.verdict.summary}</p>
            {r.verdict.evidence.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {r.verdict.evidence.map((id) => {
                  const m = r.moments.find((x) => x.id === id);
                  if (!m) return null;
                  return (
                    <Button key={id} size="sm" variant="outline" onClick={() => { pb.setPlaying(false); pb.seek(m.frame); }}>
                      <SkipForward /> {m.title} · block {m.block.toLocaleString()}
                    </Button>
                  );
                })}
              </div>
            )}
            <p className="mt-2 text-xs text-muted">{r.verdict.disclaimer}</p>
          </div>
        </CardContent>
      </Card>

      {/* player */}
      <Card className="mb-4" data-testid="replay-player">
        <CardHeader className="flex-wrap">
          <div className="min-w-0">
            <CardTitle>
              {r.token.name ?? "Unnamed token"} <span className="text-muted">({sym})</span>
            </CardTitle>
            <CardDescription>
              {pool ? (
                <>
                  Priced in {pool.quoteSymbol} on {pool.dexName} · pool <Address address={pool.address} chain={chain} kind="pool" />
                </>
              ) : (
                "No DEX pool to price against"
              )}
            </CardDescription>
          </div>
          {r.pools.length > 1 && (
            <NativeSelect aria-label="Pool" value={poolIdx ?? ""} onChange={(e) => setPoolIdx(Number(e.target.value))} className="w-56">
              {r.pools.map((p, i) => (
                <option key={p.address} value={i}>
                  {sym}/{p.quoteSymbol} · {p.dexName}
                  {p.fee ? ` ${p.fee / 10000}%` : ""} · {p.swaps} swaps
                </option>
              ))}
            </NativeSelect>
          )}
        </CardHeader>
        <CardContent>
          <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label={`Price (${quote || "quote"})`}>{curPrice != null ? fmtQ(curPrice) : "—"}</Stat>
            <Stat label="vs launch" hint="Change from the first quoted price in the window">
              <span className={cn(curPrice != null && firstPrice ? (curPrice >= firstPrice ? "text-ok" : "text-danger") : "")}>{curPrice != null && firstPrice ? `${curPrice >= firstPrice ? "+" : ""}${fmtPct(curPrice / firstPrice - 1, 1)}` : "—"}</span>
            </Stat>
            <Stat label="vs peak so far">{curPrice != null && peakSoFar > 0 ? fmtPct(curPrice / peakSoFar - 1, 1) : "—"}</Stat>
            <Stat label={`Liquidity (${quote || "quote"})`}>{poolIdx != null && f.pools[poolIdx]!.liquidityQuote != null ? fmtQ(f.pools[poolIdx]!.liquidityQuote!) : "—"}</Stat>
            <Stat label="Holders" hint="Wallets with a balance, excluding pools and burn addresses">{f.holders ?? <span className="text-sm text-muted">n/a</span>}</Stat>
            <Stat label="Buys / sells">
              {cumulative[pb.frame]!.buys} / {cumulative[pb.frame]!.sells}
            </Stat>
          </div>

          <div className="space-y-3">
            <ReplayChart testId="chart-price" label={`Price · ${quote || "quote"} per ${sym}`} values={priceSeries} playhead={pb.frame} hover={hover} onHover={setHover} onSeek={pb.seek} format={fmtQ} axisFormat={fmtAxis} markers={markers} unavailable={poolIdx == null ? "No pool" : undefined} />
            <ReplayChart testId="chart-liquidity" label={`Pool liquidity · ${quote || "quote"}`} values={liqSeries} playhead={pb.frame} hover={hover} onHover={setHover} onSeek={pb.seek} format={fmtQ} axisFormat={fmtAxis} markers={markers} height={96} unavailable={poolIdx == null ? "No pool" : undefined} />
            <ReplayChart
              testId="chart-holders"
              label="Holders"
              values={holderSeries}
              playhead={pb.frame}
              hover={hover}
              onHover={setHover}
              onSeek={pb.seek}
              format={(v) => String(Math.round(v))}
              axisFormat={(v) => String(Math.round(v))}
              markers={markers}
              height={96 + 20}
              xTicks={xTicks}
              unavailable={r.window.startsAtDeployment ? undefined : "Needs a replay from deployment"}
            />
          </div>

          {/* scrubber */}
          <div className="mt-4">
            <div className="relative mx-[7px] h-6" aria-label="Key moments">
              {r.moments.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  title={`${m.title} · block ${m.block.toLocaleString()}`}
                  aria-label={`Jump to ${m.title} at block ${m.block}`}
                  onClick={() => { pb.setPlaying(false); pb.seek(m.frame); }}
                  className="group absolute top-0 flex size-6 -translate-x-1/2 items-center justify-center"
                  style={{ left: `${n <= 1 ? 50 : (m.frame / (n - 1)) * 100}%` }}
                >
                  <span
                    className={cn(
                      "block rounded-full ring-2 ring-surface transition-transform group-hover:scale-125",
                      m.severity === "critical" ? "size-3 bg-danger" : m.severity === "warn" ? "size-2.5 bg-warn" : "size-2 bg-muted",
                      m.frame > pb.frame && "opacity-40",
                    )}
                  />
                </button>
              ))}
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(0, n - 1)}
              value={pb.frame}
              onChange={(e) => { pb.setPlaying(false); pb.seek(Number(e.target.value)); }}
              className="w-full accent-[var(--primary)]"
              aria-label="Replay position"
              aria-valuetext={`Frame ${pb.frame + 1} of ${n}, block ${f.toBlock}`}
              data-testid="replay-scrubber"
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button size="icon" variant="secondary" aria-label="Restart" onClick={() => { pb.setPlaying(false); pb.seek(0); }}>
                <RotateCcw />
              </Button>
              <Button size="icon" variant="secondary" aria-label="Step back" onClick={() => pb.seek(pb.frame - 1)}>
                <ChevronLeft />
              </Button>
              <Button onClick={pb.toggle} aria-label={pb.playing ? "Pause" : "Play"} data-testid="replay-play" className="w-24">
                {pb.playing ? <Pause /> : <Play />} {pb.playing ? "Pause" : pb.frame >= n - 1 ? "Replay" : "Play"}
              </Button>
              <Button size="icon" variant="secondary" aria-label="Step forward" onClick={() => pb.seek(pb.frame + 1)}>
                <ChevronRight />
              </Button>
              <div className="flex overflow-hidden rounded-md border border-border" role="group" aria-label="Speed">
                {SPEEDS.map((s) => (
                  <button key={s} type="button" onClick={() => pb.setSpeed(s)} className={cn("px-2.5 py-1.5 text-xs", pb.speed === s ? "bg-surface-2 font-medium text-fg" : "text-muted hover:text-fg")} aria-pressed={pb.speed === s}>
                    {s}×
                  </button>
                ))}
              </div>
              <Button size="sm" variant="ghost" disabled={!nextMoment} onClick={() => nextMoment && pb.seek(nextMoment.frame)}>
                <SkipForward /> Next moment
              </Button>
              <div className="ml-auto text-right text-xs text-muted">
                <div className="num text-fg">
                  Block {r.frames[shown]!.fromBlock === r.frames[shown]!.toBlock ? r.frames[shown]!.toBlock.toLocaleString() : `${r.frames[shown]!.fromBlock.toLocaleString()}–${r.frames[shown]!.toBlock.toLocaleString()}`}
                </div>
                <div>{hasTime ? fmtDate(r.frames[shown]!.timestamp!) : `Frame ${shown + 1} / ${n}`}</div>
              </div>
            </div>
            <div className="mt-3 flex min-h-9 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md sm:flex-nowrap bg-surface-2 px-3 py-2 text-sm" aria-live="polite" data-testid="replay-now">
              {latest ? (
                <>
                  <SeverityIcon s={latest.severity} className="shrink-0" />
                  <span className="font-medium">{latest.title}</span>
                  <span className="min-w-0 text-muted sm:truncate">{latest.description}</span>
                </>
              ) : (
                <span className="text-muted">Press play to watch the token&apos;s life unfold, or click a dot to jump to a moment.</span>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        {/* story */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Story</CardTitle>
              <CardDescription>Key moments detected in the window. Click one to jump there.</CardDescription>
            </div>
          </CardHeader>
          {!r.moments.length ? (
            <EmptyState title="Nothing notable detected in this window" />
          ) : (
            <ol className="relative space-y-0 px-4 py-3" data-testid="replay-story">
              {r.moments.map((m, i) => {
                const past = m.frame <= pb.frame;
                const isLatest = latest?.id === m.id;
                return (
                  <li key={m.id} className="relative flex gap-3 pb-4 last:pb-0">
                    {i < r.moments.length - 1 && <span className="absolute left-[7px] top-5 h-full w-px bg-border" aria-hidden />}
                    <SeverityIcon s={m.severity} className={cn("relative mt-0.5 shrink-0 bg-surface", !past && "opacity-40")} />
                    <button type="button" onClick={() => { pb.setPlaying(false); pb.seek(m.frame); }} className={cn("min-w-0 flex-1 rounded-md px-2 py-1 text-left hover:bg-surface-2", isLatest && "bg-surface-2 ring-1 ring-border", !past && "opacity-50")}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{m.title}</span>
                        {evidence.has(m.id) && <Badge tone={severityTone(r.verdict.severity)}>Evidence</Badge>}
                        {m.labels && <Labels labels={m.labels} />}
                      </div>
                      <p className="mt-0.5 text-xs text-muted">{m.description}</p>
                      <p className="mt-1 font-mono text-[11px] text-muted">
                        block {m.block.toLocaleString()}
                        {m.timestamp ? ` · ${fmtDate(m.timestamp)}` : ""}
                      </p>
                    </button>
                    {m.txHash && <TxLink hash={m.txHash} chain={chain} className="mt-1 shrink-0" />}
                  </li>
                );
              })}
            </ol>
          )}
        </Card>

        {/* live feed */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Live feed</CardTitle>
              <CardDescription>Notable events up to the playhead, newest first{r.eventsTruncated ? ". Capped at the first 1,500 events" : ""}.</CardDescription>
            </div>
          </CardHeader>
          {!feed.length ? (
            <EmptyState title="Nothing has happened yet at this point in the replay" />
          ) : (
            <ul className="max-h-[560px] divide-y divide-border overflow-y-auto" data-testid="replay-feed">
              {feed.map((e) => {
                const t = EVENT_TEXT[e.kind];
                const q = e.pool != null ? r.pools[e.pool]!.quoteSymbol : "";
                return (
                  <li key={e.id} className={cn("flex flex-col gap-1 px-4 py-2 text-xs", e.frame === pb.frame && "bg-primary-soft/40")}>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={t.tone}>{t.label}</Badge>
                      {e.actor ? <Address address={e.actor} chain={chain} /> : <span className="text-muted">—</span>}
                      <Labels labels={e.labels} />
                      <span className="ml-auto font-mono text-[11px] text-muted">#{e.block.toLocaleString()}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted">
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
                      {e.priceImpact != null && Math.abs(e.priceImpact) >= 0.0005 && <span className={cn("num", e.priceImpact < 0 ? "text-danger" : "text-ok")}>price {e.priceImpact > 0 ? "+" : ""}{fmtPct(e.priceImpact, 1)}</span>}
                      {e.shareOfPool != null && (e.shareOfPool < 0.01 ? <span className="num">&lt;1% of pool</span> : <span className={cn("num", e.shareOfPool >= 0.1 && "text-danger")}>{fmtPct(e.shareOfPool, 0)} of pool</span>)}
                      {e.shareOfSupply != null && e.kind !== "deploy" && <span className="num">{fmtPct(e.shareOfSupply, 1)} of supply</span>}
                      {e.counterparty && e.kind !== "buy" && e.kind !== "sell" && (
                        <span className="inline-flex items-center gap-1">
                          → <Address address={e.counterparty} chain={chain} />
                        </span>
                      )}
                      <TxLink hash={e.txHash} chain={chain} className="ml-auto" />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* early buyers */}
      <Card className="mb-4">
        <CardHeader>
          <div>
            <CardTitle>Early buyers</CardTitle>
            <CardDescription>The first wallets to buy, what they did next, and what they held when the window ended.</CardDescription>
          </div>
        </CardHeader>
        {!r.earlyBuyers.length ? (
          <EmptyState title="No buys in this window" />
        ) : (
          <Table data-testid="replay-buyers">
            <THead>
              <tr>
                <TH>Wallet</TH>
                <TH>First buy</TH>
                <TH className="text-right">Bought</TH>
                <TH className="text-right">Sold</TH>
                <TH className="text-right">Held at end</TH>
                <TH>Tags</TH>
              </tr>
            </THead>
            <TBody>
              {r.earlyBuyers.map((b) => (
                <TR key={b.address}>
                  <TD>
                    <Address address={b.address} chain={chain} />
                  </TD>
                  <TD className="text-xs">
                    <span className="font-mono">#{b.firstBuyBlock.toLocaleString()}</span>
                    {b.blocksAfterLaunch != null && <span className="text-muted"> · +{b.blocksAfterLaunch} block{b.blocksAfterLaunch === 1 ? "" : "s"}</span>}
                  </TD>
                  <TD className="num text-right">{fmtNum(b.bought, 2)}</TD>
                  <TD className="num text-right">{b.sold > 0 ? fmtPct(b.soldShare, 0) : <span className="text-muted">none</span>}</TD>
                  <TD className="num text-right">{b.balanceAtEnd != null ? fmtNum(b.balanceAtEnd, 2) : <span className="text-muted">n/a</span>}</TD>
                  <TD>
                    <Labels labels={b.labels} />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      {/* window, sources, data table */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>About this replay</CardTitle>
            <CardDescription>
              Blocks {r.window.fromBlock.toLocaleString()} to {r.window.toBlock.toLocaleString()} ({(r.window.toBlock - r.window.fromBlock + 1).toLocaleString()} blocks, {r.window.blocksPerFrame.toLocaleString()} per frame) · chain head {r.window.headBlock.toLocaleString()}
            </CardDescription>
          </div>
          {r.window.clamped && <Badge tone="warn">Window shortened</Badge>}
        </CardHeader>
        <CardContent className="grid gap-4 text-xs md:grid-cols-2">
          <div>
            <div className="mb-1 font-medium">Deployment</div>
            {r.deployment.available ? (
              <p className="text-muted">
                Block {r.deployment.value.block.toLocaleString()}
                {r.deployment.value.deployer && (
                  <>
                    {" "}
                    by <Address address={r.deployment.value.deployer} chain={chain} kind="deployer" />
                  </>
                )}{" "}
                · source: {r.deployment.source}
              </p>
            ) : (
              <p className="text-muted">{r.deployment.reason}</p>
            )}
            <div className="mb-1 mt-3 font-medium">Sources</div>
            <ul className="list-disc space-y-0.5 pl-4 text-muted">
              {r.sources.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
          <div>
            <div className="mb-1 font-medium">Limitations</div>
            <ul className="list-disc space-y-0.5 pl-4 text-muted">
              {r.limitations.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
        </CardContent>
        <details className="border-t border-border">
          <summary className="cursor-pointer px-4 py-2 text-xs text-muted hover:text-fg">Frame data table</summary>
          <div className="max-h-96 overflow-y-auto">
            <Table>
              <THead>
                <tr>
                  <TH>Blocks</TH>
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
                {r.frames.map((x) => (
                  <TR key={x.index} className={cn(x.index === pb.frame && "bg-primary-soft/40")}>
                    <TD className="font-mono text-xs">{x.fromBlock === x.toBlock ? x.toBlock : `${x.fromBlock}–${x.toBlock}`}</TD>
                    <TD className="text-xs text-muted">{x.timestamp ? fmtDate(x.timestamp) : "—"}</TD>
                    <TD className="num text-right">{poolIdx != null && x.pools[poolIdx]!.price != null ? fmtQ(x.pools[poolIdx]!.price!) : "—"}</TD>
                    <TD className="num text-right">{poolIdx != null && x.pools[poolIdx]!.liquidityQuote != null ? fmtQ(x.pools[poolIdx]!.liquidityQuote!) : "—"}</TD>
                    <TD className="num text-right">{x.holders ?? "—"}</TD>
                    <TD className="num text-right">{x.top10Share != null ? fmtPct(x.top10Share, 1) : "—"}</TD>
                    <TD className="num text-right">{x.buys}</TD>
                    <TD className="num text-right">{x.sells}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        </details>
      </Card>
    </>
  );
}

/* ------------------------------------------------------------------------- */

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
  return (
    <>
      <PageHeader
        eyebrow="Rug Replay"
        title={q.data ? `${q.data.token.name ?? "Token"} replay` : "Rug Replay"}
        description="Replay a token's life block by block, straight from onchain logs: deployment, liquidity, the first buyers, and what happened next. RADAR marks the moments that matter and names the pattern."
        actions={
          q.data ? (
            <Button size="sm" variant="secondary" asChild>
              <Link href={`/app/token/${chain}/${address}`}>Token report</Link>
            </Button>
          ) : undefined
        }
      />
      <Card className="mb-5">
        <CardContent className="space-y-3">
          <AddressForm testId="replay-scan" cta="Replay" placeholder="0x… token address" initialAddress={address} initialChain={chain || undefined} onSubmit={(c, a) => go({ chain: c, address: a })} />
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-muted">Window</span>
              <div className="flex overflow-hidden rounded-md border border-border" role="group" aria-label="Window length">
                {WINDOWS.map((w) => (
                  <button key={w.v} type="button" aria-pressed={windowH === w.v} onClick={() => go({ window: w.v })} className={cn("px-2.5 py-1.5", windowH === w.v ? "bg-surface-2 font-medium text-fg" : "text-muted hover:text-fg")}>
                    {w.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-muted">Start</span>
              <div className="flex overflow-hidden rounded-md border border-border" role="group" aria-label="Window anchor">
                {[
                  { v: "deploy", label: "From deployment" },
                  { v: "latest", label: "Most recent" },
                ].map((a) => (
                  <button key={a.v} type="button" aria-pressed={anchor === a.v} onClick={() => go({ anchor: a.v })} className={cn("px-2.5 py-1.5", anchor === a.v ? "bg-surface-2 font-medium text-fg" : "text-muted hover:text-fg")}>
                    {a.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
      {!address ? (
        <Card>
          <EmptyState title="Enter a token address to replay it">
            RADAR finds the deployment block, reads every transfer and pool event after it, and plays them back. It works best on tokens younger than a few days. For older tokens, use &ldquo;Most recent&rdquo; to replay the latest window. You can also open any token report and click Replay.
          </EmptyState>
        </Card>
      ) : q.isLoading ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-2 py-8">
            <Spinner label="Replaying… reading every block's logs. This can take up to a minute on public RPCs." />
          </CardContent>
        </Card>
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <Replay key={`${chain}:${address}:${windowH}:${anchor}`} r={q.data!} chain={chain} />
      )}
    </>
  );
}

export default function ReplayPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <Inner />
    </Suspense>
  );
}
