"use client";
import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client/api";
import { PageHeader } from "@/components/radar/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AddressForm } from "@/components/radar/address-form";
import { Address, TxLink } from "@/components/radar/address";
import { EmptyState, ErrorState, LoadingRows, Unavailable } from "@/components/radar/states";
import { FindingsList, ScoreCard, type RiskReport } from "@/components/radar/risk/findings";
import { WatchButton } from "@/components/radar/watch-button";
import { fmtDate } from "@/lib/utils";

interface ContractResp {
  report: RiskReport;
  contract: { available: true; provider: string; verified: boolean | null; contractName?: string; compiler?: string; creator?: string; creationTx?: string; proxyImplementation?: string } | { available: false; reason: string };
  history: { id: string; score: number; createdAt: string }[];
}

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const chain = sp.get("chain") ?? "";
  const address = sp.get("address") ?? "";
  const q = useQuery({ queryKey: ["contract", chain, address], queryFn: async () => (await api.get<ContractResp>(`/api/contracts/${chain}/${address}`)).data, enabled: !!chain && !!address });
  return (
    <>
      <PageHeader eyebrow="Risk Radar" title="Smart contract intelligence" description="Direct inspection of contract bytecode, EIP-1967 storage slots and owner state, cross-checked with verified ABIs and third-party data where available. Findings are indicators, not guarantees." />
      <Card className="mb-5">
        <CardContent>
          <AddressForm testId="contract-scan" cta="Analyze contract" placeholder="0x… contract address" initialAddress={address} initialChain={chain || undefined} onSubmit={(c, a) => router.push(`/app/contracts?chain=${c}&address=${a}`)} />
        </CardContent>
      </Card>
      {!address ? (
        <Card>
          <EmptyState title="Enter a contract address">RADAR checks ownership, mint, blacklist, pause, fee and trading controls, proxy upgradeability, and — for tokens — holder concentration and liquidity.</EmptyState>
        </Card>
      ) : q.isLoading ? (
        <Card>
          <LoadingRows rows={6} />
        </Card>
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Findings</CardTitle>
                <CardDescription>Expand a finding for evidence, detection method and limitations. Analyzed {fmtDate(q.data!.report.analyzedAt)}.</CardDescription>
              </div>
              <WatchButton kind="TOKEN" chain={chain} address={address} />
            </CardHeader>
            <FindingsList findings={q.data!.report.findings} />
          </Card>
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Indicator score</CardTitle>
              </CardHeader>
              <CardContent>
                <ScoreCard r={q.data!.report} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Contract facts</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <Fact k="Bytecode size">{q.data!.report.isContract ? `${q.data!.report.bytecodeSize.toLocaleString()} bytes` : "No code (EOA)"}</Fact>
                <Fact k="Proxy">{q.data!.report.proxy.kind ?? "None detected"}</Fact>
                {q.data!.report.proxy.implementation && (
                  <Fact k="Implementation">
                    <Address address={q.data!.report.proxy.implementation} chain={chain} kind="contract" />
                  </Fact>
                )}
                {q.data!.report.proxy.admin && (
                  <Fact k="Proxy admin">
                    <Address address={q.data!.report.proxy.admin} chain={chain} />
                  </Fact>
                )}
                <Fact k="Owner">{q.data!.report.owner.readable ? q.data!.report.owner.renounced ? <Badge tone="green">Renounced</Badge> : <Address address={q.data!.report.owner.address} chain={chain} /> : "No owner() getter"}</Fact>
                {q.data!.contract.available ? (
                  <>
                    <Fact k="Verified">{q.data!.contract.verified ? <Badge tone="green">Yes</Badge> : q.data!.contract.verified === false ? <Badge tone="warn">No</Badge> : "Unknown"}</Fact>
                    {q.data!.contract.contractName && <Fact k="Name">{q.data!.contract.contractName}</Fact>}
                    {q.data!.contract.creator && (
                      <Fact k="Creator">
                        <Address address={q.data!.contract.creator} chain={chain} kind="deployer" />
                      </Fact>
                    )}
                    {q.data!.contract.creationTx && (
                      <Fact k="Creation tx">
                        <TxLink hash={q.data!.contract.creationTx} chain={chain} />
                      </Fact>
                    )}
                  </>
                ) : (
                  <Fact k="Explorer data">
                    <Unavailable reason={q.data!.contract.reason} compact />
                  </Fact>
                )}
                <div className="pt-2 text-[11px] text-muted">Sources: {q.data!.report.sources.join(" · ")}</div>
                <Link className="text-xs text-primary hover:underline" href={`/app/token/${chain}/${address}`}>
                  Open as token →
                </Link>
              </CardContent>
            </Card>
            {q.data!.history.length > 1 && (
              <Card>
                <CardHeader>
                  <CardTitle>Analysis history</CardTitle>
                </CardHeader>
                <ul className="divide-y divide-border text-xs">
                  {q.data!.history.map((h) => (
                    <li key={h.id} className="flex justify-between px-4 py-1.5">
                      <span className="text-muted">{fmtDate(h.createdAt)}</span>
                      <span className="num">{h.score} pts</span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Fact({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-muted">{k}</span>
      <span className="min-w-0 truncate text-right">{children}</span>
    </div>
  );
}

export default function ContractsPage() {
  return (
    <Suspense fallback={<LoadingRows />}>
      <Inner />
    </Suspense>
  );
}
