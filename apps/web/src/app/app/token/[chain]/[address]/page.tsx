"use client";
import { use, useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, ExternalLink, RefreshCw, ShieldAlert } from "lucide-react";
import { getChain } from "@radar/chains";
import { api, type Measured } from "@/lib/client/api";
import { PageHeader } from "@/components/radar/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Address, ChainBadge, CopyButton, TxLink } from "@/components/radar/address";
import { EmptyState, ErrorState, LoadingRows, MeasuredValue, Stat, Unavailable } from "@/components/radar/states";
import { WatchButton } from "@/components/radar/watch-button";
import { PriceChart, ShareBars, type Candle } from "@/components/radar/price-chart";
import { FindingsList, ScoreCard, type RiskReport } from "@/components/radar/risk/findings";
import { fmtNum, fmtPct, fmtUsd, shortAddr, units } from "@/lib/utils";

interface Pool {
  dexName: string;
  kind: string;
  address: string;
  fee?: number;
  quoteSymbol: string;
  quoteToken: string;
  baseAmount: string;
  quoteAmount: string;
  priceInQuote: number | null;
  liquidityUsd: number | null;
  priceUsd: number | null;
}
interface Report {
  chain: { id: number; slug: string; name: string };
  metadata: { address: string; name: string | null; symbol: string | null; decimals: number; totalSupply: string };
  totalSupplyFormatted: number;
  market: { pools: Pool[]; priceUsd: Measured<number>; nativeUsd: Measured<number>; totalLiquidityUsd: Measured<number> };
  fdvUsd: Measured<number>;
  marketCapUsd: Measured<number>;
  holders: Measured<{ list: { address: string; balance: string; share: number; label?: string }[]; count?: number; top10Share: number; provider: string }>;
  contract: Measured<{ verified: boolean | null; contractName?: string; creator?: string; creationTx?: string; proxyImplementation?: string; provider: string }>;
  risk: Measured<RiskReport>;
  generatedAt: string;
}
interface Transfers {
  fromBlock: string;
  toBlock: string;
  total: number;
  transfers: { txHash: string; logIndex: number; blockNumber: string; from: string; to: string; value: string }[];
}
interface Chart {
  pool: string | null;
  quoteSymbol?: string;
  candles: Candle[];
  volume: { time: number; value: number }[];
}

export default function TokenPage({ params }: { params: Promise<{ chain: string; address: string }> }) {
  const { chain: chainParam, address } = use(params);
  const chain = getChain(chainParam);
  const [interval, setInterval] = useState("15m");
  const report = useQuery({ queryKey: ["token", chainParam, address], queryFn: async () => (await api.get<Report>(`/api/tokens/${chainParam}/${address}`)).data, staleTime: 60_000 });
  const transfers = useQuery({ queryKey: ["token-transfers", chainParam, address], queryFn: async () => api.get<Transfers>(`/api/tokens/${chainParam}/${address}/transfers`), enabled: report.isSuccess, refetchInterval: 30_000 });
  const chart = useQuery({ queryKey: ["token-chart", chainParam, address, interval], queryFn: async () => api.get<Chart>(`/api/tokens/${chainParam}/${address}/chart?interval=${interval}`), enabled: report.isSuccess });

  const vol24 = useMemo(() => {
    const v = chart.data?.data.volume ?? [];
    const since = Date.now() / 1000 - 86400;
    return v.length ? v.filter((x) => x.time >= since).reduce((s, x) => s + x.value, 0) : null;
  }, [chart.data]);

  if (!chain) return <ErrorState error={{ message: `Unsupported network "${chainParam}"`, code: "UNSUPPORTED_CHAIN" }} />;
  if (report.isLoading)
    return (
      <>
        <PageHeader eyebrow="Token Radar" title={<span className="font-mono text-lg">{shortAddr(address, 8)}</span>} description={`Reading contract on ${chain.name}…`} />
        <Card>
          <LoadingRows rows={8} />
        </Card>
      </>
    );
  if (report.error)
    return (
      <>
        <PageHeader eyebrow="Token Radar" title={<span className="font-mono text-lg">{shortAddr(address, 8)}</span>} />
        <ErrorState error={report.error} onRetry={() => report.refetch()} />
        {(report.error as { code?: string }).code === "NOT_A_CONTRACT" && (
          <p className="mt-3 text-sm text-muted">
            This looks like a wallet. <Link className="text-primary hover:underline" href={`/app/wallet/${chain.slug}/${address}`}>Open in Wallet Radar →</Link>
          </p>
        )}
      </>
    );
  const r = report.data!;
  const m = r.metadata;
  const verified = r.contract.available ? r.contract.value.verified : null;
  return (
    <>
      <PageHeader
        eyebrow="Token Radar"
        title={
          <span className="flex items-center gap-2">
            {m.symbol ?? "Unknown"} <span className="text-base font-normal text-muted">{m.name}</span>
            {verified && <BadgeCheck className="size-5 text-ok" aria-label="Verified source" />}
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-3">
            <ChainBadge chain={r.chain.slug} />
            <span className="inline-flex items-center gap-1 font-mono text-xs">
              {m.address} <CopyButton value={m.address} />
            </span>
            <a className="inline-flex items-center gap-1 text-xs text-primary hover:underline" href={`${chain.explorerUrl}/token/${m.address}`} target="_blank" rel="noreferrer noopener">
              Explorer <ExternalLink className="size-3" />
            </a>
          </span>
        }
        actions={
          <>
            <WatchButton kind="TOKEN" chain={r.chain.slug} address={m.address} label={m.symbol} />
            <Button size="sm" variant="secondary" asChild>
              <Link href={`/app/replay?chain=${r.chain.slug}&address=${m.address}`}>Replay</Link>
            </Button>
            <Button size="sm" variant="secondary" asChild>
              <Link href={`/app/alerts?new=PRICE_MOVE&chain=${r.chain.slug}&target=${m.address}`}>Create alert</Link>
            </Button>
            <Button size="sm" variant="ghost" onClick={() => report.refetch()} aria-label="Refresh">
              <RefreshCw />
            </Button>
          </>
        }
      />

      {chain.testnet && <div className="mb-4 rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn">Testnet token — no monetary value.</div>}

      <Card className="mb-4">
        <CardContent className="grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-6" data-testid="token-stats">
          <Stat label="Price (USD)">
            <MeasuredValue m={r.market.priceUsd} render={(v) => fmtUsd(v)} />
          </Stat>
          <Stat label="FDV" hint="Fully diluted valuation = price × total supply">
            <MeasuredValue m={r.fdvUsd} render={(v) => fmtUsd(v, { compact: true })} />
          </Stat>
          <Stat label="Market cap" hint="Circulating market cap">
            <MeasuredValue m={r.marketCapUsd} render={(v) => fmtUsd(v, { compact: true })} />
          </Stat>
          <Stat label="DEX liquidity">
            <MeasuredValue m={r.market.totalLiquidityUsd} render={(v) => fmtUsd(v, { compact: true })} />
          </Stat>
          <Stat label="Holders">
            {r.holders.available ? (r.holders.value.count != null ? r.holders.value.count.toLocaleString() : <Unavailable reason="Count not reported" compact />) : <Unavailable reason={r.holders.reason} compact />}
          </Stat>
          <Stat label="Total supply">
            <span title={m.totalSupply}>{fmtNum(r.totalSupplyFormatted, 2)}</span>
          </Stat>
        </CardContent>
        <div className="border-t border-border px-4 py-2 text-[11px] text-muted">
          Decimals {m.decimals} · {r.market.priceUsd.available ? `Price source: ${r.market.priceUsd.source}` : `Price: ${r.market.priceUsd.reason}`} · Generated {new Date(r.generatedAt).toLocaleTimeString()}
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Price (indexed swaps)</CardTitle>
                <CardDescription>
                  {chart.data?.data.pool ? (
                    <>
                      Execution prices in {chart.data.data.quoteSymbol} from pool {shortAddr(chart.data.data.pool)}. 24h indexed volume: {vol24 != null ? fmtUsd(vol24, { compact: true }) : "unavailable"}
                    </>
                  ) : (
                    "Built from swap events the RADAR worker has indexed."
                  )}
                </CardDescription>
              </div>
              <NativeSelect value={interval} onChange={(e) => setInterval(e.target.value)} aria-label="Interval" className="h-8">
                {["5m", "15m", "1h", "4h", "1d"].map((i) => (
                  <option key={i}>{i}</option>
                ))}
              </NativeSelect>
            </CardHeader>
            <CardContent>
              {chart.isLoading ? (
                <LoadingRows rows={6} />
              ) : chart.error ? (
                <ErrorState error={chart.error} />
              ) : chart.data!.data.candles.length ? (
                <PriceChart candles={chart.data!.data.candles} volume={chart.data!.data.volume} />
              ) : (
                <EmptyState title="No indexed price history">{(chart.data!.meta?.reason as string) ?? "No swaps indexed for this token yet."} The chart fills in as the worker indexes this token&apos;s pools.</EmptyState>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Liquidity pools</CardTitle>
                <CardDescription>Discovered via factory lookups against wrapped {chain.nativeCurrency.symbol} and registered stablecoins on configured DEXes.</CardDescription>
              </div>
            </CardHeader>
            {!r.market.pools.length ? (
              <EmptyState title="No pools found">{r.market.priceUsd.available ? "" : r.market.priceUsd.reason}</EmptyState>
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>DEX</TH>
                    <TH>Pair</TH>
                    <TH>Pool</TH>
                    <TH className="text-right">Price</TH>
                    <TH className="text-right">Reserves</TH>
                    <TH className="text-right">Liquidity</TH>
                  </tr>
                </THead>
                <TBody>
                  {r.market.pools.map((p) => (
                    <TR key={p.address}>
                      <TD>
                        {p.dexName}
                        {p.fee != null && <span className="ml-1 text-xs text-muted">{p.fee / 10_000}%</span>}
                      </TD>
                      <TD>
                        {m.symbol}/{p.quoteSymbol}
                      </TD>
                      <TD>
                        <Address address={p.address} chain={r.chain.slug} kind="pool" />
                      </TD>
                      <TD className="num text-right">{p.priceUsd != null ? fmtUsd(p.priceUsd) : p.priceInQuote != null ? `${fmtNum(p.priceInQuote, 8)} ${p.quoteSymbol}` : "—"}</TD>
                      <TD className="num text-right text-xs text-muted">
                        {fmtNum(units(p.baseAmount, m.decimals), 2)} {m.symbol}
                      </TD>
                      <TD className="num text-right">{p.liquidityUsd != null ? fmtUsd(p.liquidityUsd, { compact: true }) : "—"}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Recent transfers</CardTitle>
                <CardDescription>{transfers.data ? `Transfer logs in blocks ${Number(transfers.data.data.fromBlock).toLocaleString()}–${Number(transfers.data.data.toBlock).toLocaleString()} (${transfers.data.data.total} found) via ${transfers.data.meta?.source}` : "Transfer events from the latest blocks via eth_getLogs."}</CardDescription>
              </div>
            </CardHeader>
            {transfers.isLoading ? (
              <LoadingRows />
            ) : transfers.error ? (
              <ErrorState error={transfers.error} onRetry={() => transfers.refetch()} className="m-4" />
            ) : !transfers.data!.data.transfers.length ? (
              <EmptyState title="No transfers in this window" />
            ) : (
              <Table>
                <THead>
                  <tr>
                    <TH>Tx</TH>
                    <TH>Block</TH>
                    <TH>From</TH>
                    <TH>To</TH>
                    <TH className="text-right">Amount</TH>
                  </tr>
                </THead>
                <TBody>
                  {transfers.data!.data.transfers.slice(0, 25).map((t) => (
                    <TR key={`${t.txHash}-${t.logIndex}`}>
                      <TD>
                        <TxLink hash={t.txHash} chain={r.chain.slug} />
                      </TD>
                      <TD className="num text-xs text-muted">{Number(t.blockNumber).toLocaleString()}</TD>
                      <TD>
                        <Address address={t.from} chain={r.chain.slug} />
                      </TD>
                      <TD>
                        <Address address={t.to} chain={r.chain.slug} />
                      </TD>
                      <TD className="num text-right">{fmtNum(units(t.value, m.decimals), 4)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Contract</CardTitle>
              <Button size="sm" variant="ghost" asChild>
                <Link href={`/app/contracts?chain=${r.chain.slug}&address=${m.address}`}>
                  <ShieldAlert /> Full analysis
                </Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <Row k="Verified source">{r.contract.available ? verified == null ? "Unknown" : verified ? <Badge tone="green">Verified</Badge> : <Badge tone="warn">Not verified</Badge> : <Unavailable reason={r.contract.reason} compact />}</Row>
              {r.risk.available && (
                <>
                  <Row k="Owner">{r.risk.value.owner.readable ? r.risk.value.owner.renounced ? <Badge tone="green">Renounced</Badge> : <Address address={r.risk.value.owner.address} chain={r.chain.slug} /> : <span className="text-xs text-muted">No owner() getter</span>}</Row>
                  <Row k="Mint capability">{r.risk.value.findings.some((f) => f.id === "cap-mint") ? <Badge tone="danger">Detected</Badge> : <span className="text-xs text-muted">Not detected</span>}</Row>
                  <Row k="Upgradeable">{r.risk.value.proxy.kind === "eip-1967" || r.risk.value.proxy.kind === "eip-1967-beacon" ? <Badge tone="danger">Proxy</Badge> : r.risk.value.proxy.kind ? <Badge>{r.risk.value.proxy.kind}</Badge> : <span className="text-xs text-muted">No standard proxy</span>}</Row>
                </>
              )}
              {r.contract.available && r.contract.value.creator && (
                <Row k="Deployer">
                  <Address address={r.contract.value.creator} chain={r.chain.slug} kind="deployer" />
                </Row>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Risk indicators</CardTitle>
            </CardHeader>
            {r.risk.available ? (
              <>
                <CardContent className="border-b border-border">
                  <ScoreCard r={r.risk.value} />
                </CardContent>
                <FindingsList findings={r.risk.value.findings} />
              </>
            ) : (
              <CardContent>
                <Unavailable reason={r.risk.reason} />
              </CardContent>
            )}
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Holder distribution</CardTitle>
                <CardDescription>{r.holders.available ? `Top holders via ${r.holders.value.provider}. Top 10 (excl. burn/pools): ${fmtPct(r.holders.value.top10Share)}` : "Requires an indexer with holder data."}</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {r.holders.available ? (
                <ShareBars rows={r.holders.value.list.slice(0, 15).map((h) => ({ label: <Address address={h.address} chain={r.chain.slug} />, share: h.share, tag: h.label }))} />
              ) : (
                <Unavailable reason={r.holders.reason} />
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-muted">{k}</span>
      <span className="min-w-0 text-right">{children}</span>
    </div>
  );
}
