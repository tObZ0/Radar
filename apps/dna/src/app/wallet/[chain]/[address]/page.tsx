"use client";
import { useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { useWallet } from "@/components/dna/wallet-context";
import { DemoBanner, TxLink } from "@/components/dna/bits";
import { ScoreGrid } from "@/components/dna/scores";
import { BehaviorDna, Classifications, KeyFacts, fmtMetric } from "@/components/dna/sections";
import { AiExplain } from "@/components/dna/ai-report";
import { HourStrip, PairedBars, SingleBars } from "@/components/charts/charts";
import { Badge, Panel, PanelHeader, Segmented, Table, Tip } from "@/components/ui/primitives";
import { cn, fmtAmount, fmtDate, fmtDuration, fmtNum, fmtPct, fmtUsd, pnlClass } from "@/lib/utils";

export default function ProfilePage() {
  const { profile: p, network, address } = useWallet();
  const m = p.metrics;
  const [actMode, setActMode] = useState<"usd" | "count">("usd");
  const monthly = useMemo(() => m.monthly.map((x) => ({ period: x.period, buyUsd: x.buyUsd, sellUsd: x.sellUsd, buys: x.buys, sells: x.sells })), [m.monthly]);

  return (
    <div className="space-y-4">
      {p.dataMode === "demo" ? <DemoBanner /> : null}

      <Panel className="px-4 py-3.5">
        <div className="label-caps mb-1.5">Summary</div>
        <div className="space-y-1 text-[13px] leading-relaxed text-fg-2">
          {p.summary.map((s, i) => (
            <p key={i}>{s}</p>
          ))}
        </div>
      </Panel>

      <KeyFacts
        items={[
          { label: "First activity", value: fmtDate(m.firstSeen), sub: m.firstSeenIsLowerBound ? "lower bound: history truncated" : `last ${fmtDate(m.lastActive)}`, hint: m.firstSeenIsLowerBound ? "Older history exists beyond the fetched window." : undefined },
          { label: "Transactions", value: fmtNum(m.totalTxs), sub: `${fmtNum(m.walletSentTxs)} sent by wallet` },
          { label: "Active days", value: fmtNum(m.activeDays), sub: `${fmtNum(m.swaps)} swaps` },
          { label: "Tokens traded", value: fmtNum(m.tokensTraded), sub: `${m.closedPositions} closed · ${m.openPositions} open` },
          { label: "Realized PnL", value: fmtMetric(m.realizedPnlUsd), tone: pnlClass(m.realizedPnlUsd.value), sub: m.realizedPnlUsd.reason, hint: "FIFO realised profit on sells whose cost basis is known." },
          { label: "Unrealized PnL", value: fmtMetric(m.unrealizedPnlUsd), tone: pnlClass(m.unrealizedPnlUsd.value), sub: "estimate at current price", hint: "Remaining quantity × current price − remaining FIFO cost. An estimate, not a realised result." },
          { label: "Win rate", value: fmtMetric(m.winRate), sub: m.winRate.reason },
          { label: "Median holding", value: fmtMetric(m.medianHoldingSeconds), sub: `avg ${fmtDuration(m.avgHoldingSeconds.value)}` },
        ]}
      />

      <ScoreGrid scores={p.scores} network={p.network} />

      <div className="grid gap-4 xl:grid-cols-[1fr_1.35fr]">
        <Classifications items={p.classifications} network={p.network} />
        <AiExplain network={network} address={address} net={p.network} />
      </div>

      <BehaviorDna findings={p.behavior} network={p.network} gated={p.gated.advancedBehavior} />

      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Panel>
          <PanelHeader
            title="Trading activity by month"
            subtitle={actMode === "usd" ? "USD value of buys and sells (priced trades only)" : "Number of buys and sells"}
            right={<Segmented size="sm" value={actMode} onChange={setActMode} options={[{ value: "usd", label: "USD" }, { value: "count", label: "Count" }]} />}
          />
          <div className="p-4">
            {monthly.length ? (
              actMode === "usd" ? (
                <PairedBars data={monthly} a={{ key: "buyUsd", label: "Bought" }} b={{ key: "sellUsd", label: "Sold" }} />
              ) : (
                <PairedBars data={monthly} a={{ key: "buys", label: "Buys" }} b={{ key: "sells", label: "Sells" }} money={false} />
              )
            ) : (
              <p className="py-10 text-center text-xs text-muted">No trades detected.</p>
            )}
          </div>
        </Panel>
        <Panel>
          <PanelHeader title="Holding period distribution" subtitle="Closed lots by time held (quantity-weighted per sell)" />
          <div className="p-4">
            <SingleBars data={m.holdingBuckets.map((b) => ({ bucket: b.bucket, count: b.count }))} x="bucket" y="count" name="Sells" />
            <div className="mt-4">
              <div className="label-caps mb-1.5">Activity by hour (UTC)</div>
              <HourStrip hours={m.hourOfDay} />
            </div>
          </div>
        </Panel>
      </div>

      <EarlyEntries />
      <Positions />
      <DefiActivityPanel />
      <DataQuality />
    </div>
  );
}

function EarlyEntries() {
  const { profile: p } = useWallet();
  const e = p.early;
  const rows = [...e.entries].sort((a, b) => b.timestamp - a.timestamp);
  return (
    <Panel>
      <PanelHeader
        title="Early entry analysis"
        subtitle={`First buys of each position compared with the token's earliest recorded market price. Early = within ${e.criteria.earlyWindowDays} days of first price; hit = rose ≥ ${fmtPct(e.criteria.hitThreshold)} within ${e.criteria.horizonDays} days.`}
        right={
          <div className="flex gap-3 text-xs">
            <span className="text-muted">
              evaluated <span className="num text-fg">{e.evaluated}</span>
            </span>
            <span className="text-muted">
              early <span className="num text-fg">{e.earlyEntries}</span>
            </span>
            <span className="text-muted">
              hits <span className="num text-fg">{e.hits}</span>
            </span>
            <span className="text-muted">
              hit rate <span className="num text-fg">{fmtPct(e.hitRate)}</span>
            </span>
          </div>
        }
      />
      {!rows.length ? (
        <p className="px-4 py-6 text-xs text-muted">No priced entries to evaluate.</p>
      ) : (
        <div className="max-h-[360px] overflow-y-auto">
          <Table>
            <thead className="sticky top-0 bg-panel">
              <tr>
                <th>Date</th>
                <th>Token</th>
                <th className="!text-right">Entry price</th>
                <th className="!text-right">Token age at entry</th>
                <th className="!text-right">7d before</th>
                <th className="!text-right">+7d</th>
                <th className="!text-right">+30d</th>
                <th>Result</th>
                <th>Tx</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 60).map((r) => (
                <tr key={r.positionId}>
                  <td className="num text-muted">{fmtDate(r.timestamp)}</td>
                  <td className="font-medium text-fg">{r.token.symbol}</td>
                  <td className="num text-right">{r.entryPriceUsd === null ? "—" : `$${fmtAmount(r.entryPriceUsd)}`}</td>
                  <td className="num text-right">{r.tokenAgeAtEntrySeconds === null ? <span className="text-faint">unknown</span> : fmtDuration(r.tokenAgeAtEntrySeconds)}</td>
                  <td className={cn("num text-right", pnlClass(r.preEntryChange7d))}>{fmtPct(r.preEntryChange7d, 0, true)}</td>
                  <td className={cn("num text-right", pnlClass(r.change7d))}>{fmtPct(r.change7d, 0, true)}</td>
                  <td className={cn("num text-right", pnlClass(r.change30d))}>{fmtPct(r.change30d, 0, true)}</td>
                  <td>
                    <div className="flex gap-1">
                      {r.early ? <Badge tone="accent">early</Badge> : null}
                      {r.hit ? <Badge tone="up">hit</Badge> : null}
                    </div>
                  </td>
                  <td>
                    <TxLink hash={r.hash} network={p.network} className="text-[11px]" />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
      {!e.volumeDataAvailable ? <p className="border-t border-line px-4 py-2 text-[11px] text-faint">Volume change after entry is not available: no DEX volume source covers these tokens, or it is disabled.</p> : null}
    </Panel>
  );
}

function Positions() {
  const { profile: p } = useWallet();
  const [status, setStatus] = useState<"all" | "open" | "closed">("all");
  const rows = p.positions.filter((x) => status === "all" || x.status === status).sort((a, b) => (b.costUsd ?? 0) - (a.costUsd ?? 0));
  return (
    <Panel>
      <PanelHeader
        title="Positions"
        subtitle="Reconstructed with a FIFO lot ledger. Positions with tokens received by transfer have partial cost basis."
        right={<Segmented size="sm" value={status} onChange={setStatus} options={[{ value: "all", label: `All ${p.positions.length}` }, { value: "open", label: "Open" }, { value: "closed", label: "Closed" }]} />}
      />
      <div className="max-h-[420px] overflow-y-auto">
        <Table>
          <thead className="sticky top-0 bg-panel">
            <tr>
              <th>Token</th>
              <th>Status</th>
              <th>Opened</th>
              <th className="!text-right">Buys / sells</th>
              <th className="!text-right">Cost</th>
              <th className="!text-right">Proceeds</th>
              <th className="!text-right">Realized</th>
              <th className="!text-right">ROI</th>
              <th className="!text-right">Unrealized (est.)</th>
              <th className="!text-right">Held</th>
              <th>Exit</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 100).map((x) => (
              <tr key={x.id}>
                <td className="font-medium text-fg">
                  {x.token.symbol}
                  {x.costCoverage < 1 ? (
                    <Tip content={`Cost basis known for ${fmtPct(x.costCoverage)} of the quantity (the rest arrived by transfer).`}>
                      <AlertTriangle className="ml-1 inline size-3 cursor-help text-warn" />
                    </Tip>
                  ) : null}
                </td>
                <td>
                  <Badge tone={x.status === "open" ? "accent" : "neutral"}>{x.status}</Badge>
                </td>
                <td className="num text-muted">{fmtDate(x.openedAt)}</td>
                <td className="num text-right">
                  {x.buys} / {x.sells}
                </td>
                <td className="num text-right">{fmtUsd(x.costUsd)}</td>
                <td className="num text-right">{fmtUsd(x.proceedsUsd)}</td>
                <td className={cn("num text-right", pnlClass(x.realizedPnlUsd))}>{fmtUsd(x.realizedPnlUsd, { sign: true })}</td>
                <td className={cn("num text-right", pnlClass(x.realizedRoi))}>{fmtPct(x.realizedRoi, 0, true)}</td>
                <td className={cn("num text-right", pnlClass(x.unrealizedPnlUsd))}>{x.status === "open" ? fmtUsd(x.unrealizedPnlUsd, { sign: true }) : ""}</td>
                <td className="num text-right">{fmtDuration(x.avgHoldingSeconds)}</td>
                <td className="text-muted">{x.exitStyle}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
    </Panel>
  );
}

function DefiActivityPanel() {
  const { profile: p } = useWallet();
  const d = p.defi;
  if (!d || (!d.protocols.length && !d.bridges.length)) return null;
  return (
    <Panel>
      <PanelHeader
        title="DeFi activity"
        subtitle="Deposits and withdrawals of receipt tokens (lending, vaults, staking, LP tokens) and probable bridge transfers. These are not counted as trades."
      />
      <div className="grid grid-cols-2 gap-px border-b border-line bg-line sm:grid-cols-4">
        {[
          ["Deposits", d.deposits],
          ["Withdrawals", d.withdrawals],
          ["Liquidity adds / removes", `${d.liquidityAdds} / ${d.liquidityRemoves}`],
          ["Probable bridge transfers", d.bridgeOut],
        ].map(([label, value]) => (
          <div key={String(label)} className="bg-panel px-4 py-2.5">
            <div className="text-[11px] text-muted">{label}</div>
            <div className="num text-[15px] text-fg">{value}</div>
          </div>
        ))}
      </div>
      {d.protocols.length ? (
        <div className="max-h-[320px] overflow-y-auto">
          <Table>
            <thead className="sticky top-0 bg-panel">
              <tr>
                <th>Receipt token</th>
                <th>Type</th>
                <th>Assets</th>
                <th className="!text-right">Deposits / withdrawals</th>
                <th>Last</th>
                <th>Latest transaction</th>
              </tr>
            </thead>
            <tbody>
              {d.protocols.map((x) => (
                <tr key={x.contract}>
                  <td className="font-medium text-fg">
                    {x.receipt}
                    <span className="num ml-1.5 text-[11px] font-normal text-faint">
                      {x.contract.slice(0, 6)}…{x.contract.slice(-4)}
                    </span>
                  </td>
                  <td>
                    <Badge tone="neutral">{x.kind === "liquidity" ? "liquidity" : "deposit"}</Badge>
                  </td>
                  <td className="text-muted">{x.assets.join(" + ")}</td>
                  <td className="num text-right">
                    {x.deposits} / {x.withdrawals}
                  </td>
                  <td className="num text-muted">{fmtDate(x.lastAt)}</td>
                  <td>{x.evidence.length ? <TxLink hash={x.evidence[x.evidence.length - 1]!.hash} network={p.network} /> : null}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      ) : null}
      {d.bridges.length ? (
        <div className="border-t border-line px-4 py-3">
          <div className="mb-1.5 text-[11px] text-muted">Probable bridge transfers, identified by the decoded method name of a send that returned nothing on this network</div>
          <div className="flex flex-wrap gap-1.5">
            {d.bridges.map((b) => (
              <Badge key={b.method} tone="neutral">
                {b.method} × {b.count}
              </Badge>
            ))}
          </div>
        </div>
      ) : null}
    </Panel>
  );
}

function DataQuality() {
  const { profile: p } = useWallet();
  const c = p.quality.coverage;
  return (
    <Panel>
      <PanelHeader title="Data coverage & quality" subtitle="What the profile is based on, and what it is missing." />
      <div className="grid gap-4 p-4 md:grid-cols-3">
        <dl className="space-y-1.5 text-xs">
          {[
            ["History", c.complete ? "complete" : "partial (page limit reached)"],
            ["Window", `${fmtDate(c.oldestTimestamp)} → ${fmtDate(c.newestTimestamp)}`],
            ["Providers", c.providers.join(", ") || "—"],
            ["Fetched", fmtDate(c.fetchedAt, true)],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 border-b border-line/60 pb-1">
              <dt className="text-muted">{k}</dt>
              <dd className="text-right text-fg-2">{v}</dd>
            </div>
          ))}
        </dl>
        <dl className="space-y-1.5 text-xs">
          {[
            ["Transactions", fmtNum(c.counts.txs)],
            ["Token transfers", fmtNum(c.counts.tokenTransfers)],
            ["Internal transfers", c.internalUnavailable ? "unavailable" : fmtNum(c.counts.internal)],
            ["Trades priced", fmtPct(p.quality.pricedTradeShare)],
            ["Sells without matched buy", fmtNum(p.quality.unmatchedSells)],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 border-b border-line/60 pb-1">
              <dt className="text-muted">{k}</dt>
              <dd className="num text-right text-fg-2">{v}</dd>
            </div>
          ))}
        </dl>
        <div>
          <div className="label-caps mb-1.5">Warnings</div>
          {[...p.quality.warnings, ...c.notes].length ? (
            <ul className="space-y-1 text-xs text-fg-2">
              {[...p.quality.warnings, ...c.notes].map((w) => (
                <li key={w} className="flex gap-1.5">
                  <AlertTriangle className="mt-0.5 size-3 shrink-0 text-warn" />
                  {w}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">No data-quality warnings.</p>
          )}
        </div>
      </div>
    </Panel>
  );
}
