"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { getChain, isTxHash } from "@radar/chains";
import { api } from "@/lib/client/api";
import { PageHeader } from "@/components/radar/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Address, TxLink } from "@/components/radar/address";
import { ChainSelect } from "@/components/radar/chain-select";
import { useNetwork } from "@/components/radar/network";
import { EmptyState, ErrorState, LoadingRows, Stat } from "@/components/radar/states";
import { fmtDate, fmtNum, units } from "@/lib/utils";

interface TxDetail {
  chain: { slug: string; name: string; symbol: string };
  hash: string;
  status: string;
  blockNumber: string | null;
  timestamp: number | null;
  from: string;
  to: string | null;
  contractCreated: string | null;
  valueFormatted: string;
  feeFormatted: string | null;
  gasUsed: string | null;
  methodId: string | null;
  nonce: number;
  logs: { address: string; logIndex: number; topic0: string | null; decoded: Record<string, string | number> | null }[];
  tokenMeta: { address: string; symbol: string | null; decimals: number }[];
  explorerUrl: string;
}
interface Recent {
  blockNumber: string;
  timestamp: number;
  txCount: number;
  transactions: { hash: string; from: string; to: string | null; value: string; methodId: string | null }[];
}

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const { chain: net } = useNetwork();
  const chain = sp.get("chain") ?? net.slug;
  const hash = sp.get("hash") ?? "";
  const [input, setInput] = useState(hash);
  const [slug, setSlug] = useState(chain);
  const [err, setErr] = useState<string | null>(null);
  const tx = useQuery({ queryKey: ["tx", chain, hash], queryFn: async () => (await api.get<TxDetail>(`/api/transactions/${chain}/${hash}`)).data, enabled: !!hash });
  const recent = useQuery({ queryKey: ["recent", chain], queryFn: async () => (await api.get<Recent>(`/api/transactions/recent?chain=${chain}`)).data, enabled: !hash, refetchInterval: 15_000 });
  return (
    <>
      <PageHeader eyebrow="Transactions" title="Transaction explorer" description="Look up any transaction: status, value, fees and RADAR-decoded events (transfers, swaps, liquidity, ownership)." />
      <Card className="mb-5">
        <CardContent>
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (!isTxHash(input)) return setErr("Enter a 0x-prefixed 32-byte transaction hash.");
              setErr(null);
              router.push(`/app/transactions?chain=${slug}&hash=${input.trim()}`);
            }}
          >
            <ChainSelect value={slug} onChange={setSlug} />
            <div className="flex-1">
              <Input className="font-mono" value={input} onChange={(e) => setInput(e.target.value)} placeholder="0x… transaction hash" aria-label="Transaction hash" />
              {err && <p className="mt-1 text-xs text-danger">{err}</p>}
            </div>
            <Button type="submit">
              <Search /> Look up
            </Button>
          </form>
        </CardContent>
      </Card>
      {hash ? (
        tx.isLoading ? (
          <Card>
            <LoadingRows rows={6} />
          </Card>
        ) : tx.error ? (
          <ErrorState error={tx.error} onRetry={() => tx.refetch()} />
        ) : (
          <TxView t={tx.data!} />
        )
      ) : (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Latest block on {getChain(chain)?.name}</CardTitle>
              <CardDescription>{recent.data ? `Block #${Number(recent.data.blockNumber).toLocaleString()} · ${recent.data.txCount} transactions · ${fmtDate(recent.data.timestamp)}` : "Read directly from RPC."}</CardDescription>
            </div>
          </CardHeader>
          {recent.isLoading ? (
            <LoadingRows />
          ) : recent.error ? (
            <ErrorState error={recent.error} onRetry={() => recent.refetch()} className="m-4" />
          ) : !recent.data!.transactions.length ? (
            <EmptyState title="Empty block" />
          ) : (
            <Table>
              <THead>
                <tr>
                  <TH>Tx</TH>
                  <TH>From</TH>
                  <TH>To</TH>
                  <TH>Method</TH>
                  <TH className="text-right">Value</TH>
                </tr>
              </THead>
              <TBody>
                {recent.data!.transactions.map((t) => (
                  <TR key={t.hash}>
                    <TD>
                      <TxLink hash={t.hash} chain={chain} />
                    </TD>
                    <TD>
                      <Address address={t.from} chain={chain} />
                    </TD>
                    <TD>
                      <Address address={t.to} chain={chain} />
                    </TD>
                    <TD className="font-mono text-xs text-muted">{t.methodId ?? "transfer"}</TD>
                    <TD className="num text-right">{fmtNum(Number(t.value), 6)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      )}
    </>
  );
}

function TxView({ t }: { t: TxDetail }) {
  const meta = new Map(t.tokenMeta.map((m) => [m.address, m]));
  const slug = t.chain.slug;
  return (
    <div className="space-y-4" data-testid="tx-detail">
      <Card>
        <CardContent className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Stat label="Status">{t.status === "success" ? <Badge tone="green">Success</Badge> : t.status === "reverted" ? <Badge tone="danger">Reverted</Badge> : <Badge tone="warn">{t.status}</Badge>}</Stat>
          <Stat label="Block">{t.blockNumber ? Number(t.blockNumber).toLocaleString() : "Pending"}</Stat>
          <Stat label="Value">
            {fmtNum(Number(t.valueFormatted), 6)} {t.chain.symbol}
          </Stat>
          <Stat label="Fee">{t.feeFormatted ? `${fmtNum(Number(t.feeFormatted), 8)} ${t.chain.symbol}` : "—"}</Stat>
        </CardContent>
        <CardContent className="grid gap-2 border-t border-border text-sm md:grid-cols-2">
          <div>
            <span className="text-xs text-muted">From </span>
            <Address address={t.from} chain={slug} full />
          </div>
          <div>
            <span className="text-xs text-muted">To </span>
            {t.to ? <Address address={t.to} chain={slug} full /> : <span className="text-xs">Contract creation → <Address address={t.contractCreated} chain={slug} kind="contract" /></span>}
          </div>
          <div className="text-xs text-muted">
            Time: {fmtDate(t.timestamp)} · Nonce {t.nonce} · Method {t.methodId ?? "—"} · Gas used {t.gasUsed ? Number(t.gasUsed).toLocaleString() : "—"}
          </div>
          <a className="text-xs text-primary hover:underline" href={t.explorerUrl} target="_blank" rel="noreferrer noopener">
            Open in explorer →
          </a>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Event logs ({t.logs.length})</CardTitle>
        </CardHeader>
        {!t.logs.length ? (
          <EmptyState title="No logs emitted" />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>#</TH>
                <TH>Emitter</TH>
                <TH>Decoded</TH>
              </tr>
            </THead>
            <TBody>
              {t.logs.map((l) => {
                const d = l.decoded;
                const m = meta.get(l.address.toLowerCase());
                return (
                  <TR key={l.logIndex}>
                    <TD className="text-xs text-muted">{l.logIndex}</TD>
                    <TD>
                      <Address address={l.address} chain={slug} kind={d?.type === "transfer" ? "token" : d?.type?.toString().includes("swap") || d?.type?.toString().includes("mint") || d?.type?.toString().includes("burn") ? "pool" : "contract"} />
                    </TD>
                    <TD className="whitespace-normal text-xs">
                      {!d ? (
                        <span className="font-mono text-muted">{l.topic0?.slice(0, 18) ?? "anonymous"}… (not decoded)</span>
                      ) : d.type === "transfer" ? (
                        <span>
                          <Badge>Transfer</Badge> {m ? `${fmtNum(units(String(d.value), m.decimals), 6)} ${m.symbol}` : `${d.value} raw units`} from <Address address={String(d.from)} chain={slug} /> to <Address address={String(d.to)} chain={slug} />
                        </span>
                      ) : (
                        <span>
                          <Badge tone="info">{String(d.type)}</Badge>{" "}
                          <span className="font-mono text-muted">
                            {Object.entries(d)
                              .filter(([k]) => k !== "type")
                              .map(([k, v]) => `${k}=${String(v).length > 20 ? String(v).slice(0, 12) + "…" : v}`)
                              .join(" ")}
                          </span>
                        </span>
                      )}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>
    </div>
  );
}

export default function TransactionsPage() {
  return (
    <Suspense fallback={<LoadingRows />}>
      <Inner />
    </Suspense>
  );
}
