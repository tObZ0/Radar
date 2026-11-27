"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { getChain } from "@radar/chains";
import { api } from "@/lib/client/api";
import { PageHeader } from "@/components/radar/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Address, TxLink } from "@/components/radar/address";
import { ChainSelect } from "@/components/radar/chain-select";
import { EmptyState, ErrorState, LoadingRows, Stat, Unavailable } from "@/components/radar/states";
import { fmtNum, fmtPct, timeAgo, units } from "@/lib/utils";

interface Ranked {
  address: string;
  txCount: number;
  share: number;
}
interface Pulse {
  chain: { id: number; slug: string; name: string; symbol: string; testnet: boolean };
  window: { fromBlock: string; toBlock: string; blocks: number; seconds: number };
  head: { number: string; timestamp: number };
  avgBlockTimeMs: number | null;
  txCount: number;
  txPerSecond: number | null;
  mgasPerSecond: number | null;
  targetMgasPerSecond: number | null;
  avgBlockFullness: number | null;
  baseFeeWei: string | null;
  baseFeePaidWei: string | null;
  uniqueSenders: number;
  deployments: { hash: string; deployer: string; blockNumber: string; contract: string | null }[];
  topContracts: Ranked[];
  topSenders: Ranked[];
  topMethods: { selector: string; txCount: number; share: number }[];
  generatedAt: string;
}

/** Standard selectors only (keccak of the canonical signature), so labels are exact, not guessed. */
const SELECTORS: Record<string, string> = {
  "0xa9059cbb": "transfer",
  "0x23b872dd": "transferFrom",
  "0x095ea7b3": "approve",
  "0xd0e30db0": "deposit",
  "0x2e1a7d4d": "withdraw",
  "0x38ed1739": "swapExactTokensForTokens",
  "0x7ff36ab5": "swapExactETHForTokens",
  "0x18cbafe5": "swapExactTokensForETH",
  "0x414bf389": "exactInputSingle",
  "0xc04b8d59": "exactInput",
  "0xac9650d8": "multicall",
  "0x5ae401dc": "multicall (deadline)",
  "0x3593564c": "execute (Universal Router)",
  "0x40c10f19": "mint(address,uint256)",
  "0xa0712d68": "mint(uint256)",
};

const gwei = (wei: string | null) => (wei == null ? null : units(wei, 9));

function RankTable({ title, desc, rows, chain, kind }: { title: string; desc: string; rows: Ranked[]; chain: string; kind: "contract" | "wallet" }) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{desc}</CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length ? (
          <Table>
            <THead>
              <TR>
                <TH>#</TH>
                <TH>Address</TH>
                <TH className="text-right">Txs</TH>
                <TH className="text-right">Share</TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((r, i) => (
                <TR key={r.address}>
                  <TD className="text-muted">{i + 1}</TD>
                  <TD>
                    <Address address={r.address} chain={chain} kind={kind} />
                  </TD>
                  <TD className="num text-right">{r.txCount}</TD>
                  <TD className="num text-right">{fmtPct(r.share, 1)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        ) : (
          <EmptyState title="Nothing in this window" />
        )}
      </CardContent>
    </Card>
  );
}

function Inner() {
  const sp = useSearchParams();
  const [chain, setChain] = useState(sp.get("chain") ?? "elysium");
  const [blocks, setBlocks] = useState("60");
  const cfg = getChain(chain);
  const q = useQuery({
    queryKey: ["pulse", chain, blocks],
    queryFn: async () => (await api.get<Pulse>(`/api/pulse/${chain}?blocks=${blocks}`)).data,
    refetchInterval: 5_000,
    retry: 1,
  });
  const p = q.data;
  const sym = p?.chain.symbol ?? cfg?.nativeCurrency.symbol ?? "";
  return (
    <>
      <PageHeader
        eyebrow="Live"
        title={<>Chain Pulse{cfg ? <span className="text-muted">: {cfg.name}</span> : null}</>}
        description="What is moving right now, measured from the latest blocks over JSON-RPC. Built for Elysium, Kinetiq's 100 ms Layer 2 for Hyperliquid; works on any registered chain."
      />
      <div className="mb-4 flex flex-wrap items-center gap-2" data-testid="pulse-filters">
        <ChainSelect value={chain} onChange={setChain} />
        <NativeSelect value={blocks} onChange={(e) => setBlocks(e.target.value)} aria-label="Sample size">
          <option value="20">Last 20 blocks</option>
          <option value="60">Last 60 blocks</option>
          <option value="120">Last 120 blocks</option>
          <option value="200">Last 200 blocks</option>
        </NativeSelect>
        {cfg?.testnet && <Badge tone="warn">Testnet</Badge>}
        {p && (
          <span className="text-xs text-muted">
            Blocks {p.window.fromBlock}–{p.window.toBlock} · {p.window.seconds}s window · head {timeAgo(p.head.timestamp)}
          </span>
        )}
      </div>

      {cfg?.notes?.length ? (
        <Card className="mb-4">
          <CardContent className="space-y-1 py-3 text-xs text-muted">
            {cfg.notes.map((n) => (
              <p key={n}>{n}</p>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : !p ? (
        <LoadingRows rows={6} />
      ) : (
        <div className="space-y-4" data-testid="pulse-body">
          <Card>
            <CardContent className="grid grid-cols-2 gap-4 py-4 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="Block time" hint="Mean interval between sampled block timestamps">
                {p.avgBlockTimeMs == null ? <Unavailable reason="Window shorter than one second; sample more blocks" compact /> : `${fmtNum(p.avgBlockTimeMs, 0)} ms`}
              </Stat>
              <Stat label="Tx / s">{p.txPerSecond == null ? <Unavailable reason="Window shorter than one second" compact /> : fmtNum(p.txPerSecond, 2)}</Stat>
              <Stat label="Gas / s" hint={p.targetMgasPerSecond ? `Published target: ${p.targetMgasPerSecond} Mgas/s` : undefined}>
                {p.mgasPerSecond == null ? (
                  <Unavailable reason="Window shorter than one second" compact />
                ) : (
                  <>
                    {fmtNum(p.mgasPerSecond, 2)} M{p.targetMgasPerSecond ? <span className="text-xs text-muted"> / {p.targetMgasPerSecond}</span> : null}
                  </>
                )}
              </Stat>
              <Stat label="Block fullness">{p.avgBlockFullness == null ? <Unavailable reason="Gas limit not reported" compact /> : fmtPct(p.avgBlockFullness, 1)}</Stat>
              <Stat label="Base fee">{p.baseFeeWei == null ? <Unavailable reason="Chain does not report baseFeePerGas" compact /> : `${fmtNum(gwei(p.baseFeeWei), 4)} gwei`}</Stat>
              <Stat label={`Base fee paid (${sym})`} hint="Sum of baseFee × gasUsed over the window">
                {p.baseFeePaidWei == null ? <Unavailable reason="Chain does not report baseFeePerGas" compact /> : fmtNum(units(p.baseFeePaidWei, 18), 6)}
              </Stat>
              <Stat label="Transactions">{p.txCount}</Stat>
              <Stat label="Active senders">{p.uniqueSenders}</Stat>
              <Stat label="Deployments">{p.deployments.length}</Stat>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <RankTable title="Hot contracts" desc="Contracts receiving the most calls in the window" rows={p.topContracts} chain={chain} kind="contract" />
            <RankTable title="Most active senders" desc="Bots and power users show up here first" rows={p.topSenders} chain={chain} kind="wallet" />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="min-w-0">
              <CardHeader>
                <CardTitle>Trending methods</CardTitle>
                <CardDescription>Most-called 4-byte selectors. Names are shown only for standard signatures.</CardDescription>
              </CardHeader>
              <CardContent>
                {p.topMethods.length ? (
                  <Table>
                    <THead>
                      <TR>
                        <TH>Selector</TH>
                        <TH>Method</TH>
                        <TH className="text-right">Txs</TH>
                        <TH className="text-right">Share</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {p.topMethods.map((m) => (
                        <TR key={m.selector}>
                          <TD className="font-mono text-xs">{m.selector}</TD>
                          <TD>{SELECTORS[m.selector] ?? <span className="text-muted">unknown</span>}</TD>
                          <TD className="num text-right">{m.txCount}</TD>
                          <TD className="num text-right">{fmtPct(m.share, 1)}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                ) : (
                  <EmptyState title="No contract calls in this window" />
                )}
              </CardContent>
            </Card>
            <Card className="min-w-0">
              <CardHeader>
                <CardTitle>New contracts</CardTitle>
                <CardDescription>Contract-creation transactions in the window. Open one to run RADAR&apos;s risk analysis.</CardDescription>
              </CardHeader>
              <CardContent>
                {p.deployments.length ? (
                  <Table>
                    <THead>
                      <TR>
                        <TH>Contract</TH>
                        <TH>Deployer</TH>
                        <TH>Tx</TH>
                      </TR>
                    </THead>
                    <TBody>
                      {p.deployments.map((d) => (
                        <TR key={d.hash}>
                          <TD>{d.contract ? <Address address={d.contract} chain={chain} kind="contract" /> : <Unavailable reason="Receipt not available" compact />}</TD>
                          <TD>
                            <Address address={d.deployer} chain={chain} kind="deployer" />
                          </TD>
                          <TD>
                            <TxLink hash={d.hash} chain={chain} />
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                ) : (
                  <EmptyState title="No deployments in this window">Try a larger sample.</EmptyState>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}

export default function PulsePage() {
  return (
    <Suspense fallback={<LoadingRows rows={6} />}>
      <Inner />
    </Suspense>
  );
}
