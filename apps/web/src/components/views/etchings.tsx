"use client";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api, qs } from "@/lib/client";
import { ago, etchedAgo, amount, compact, int, pct } from "@/lib/format";
import type { Etchings } from "@/lib/types";
import { RuneLink, TxLink, WalletLink } from "../entities";
import { useLive } from "../providers";
import { useDebounced } from "../shell";
import { Badge, Button, Card, Empty, ErrorState, Input, PageHeader, Rows, Select, Table, Td, Th } from "../ui";

export function EtchingsView() {
  const live = useLive();
  const [text, setText] = useState("");
  const [mintable, setMintable] = useState("");
  const q = useDebounced(text.trim(), 300);
  const query = useInfiniteQuery({
    queryKey: ["etchings", q, mintable],
    queryFn: ({ pageParam }) => api<Etchings>(`/api/etchings${qs({ limit: 40, before: pageParam, q, mintable })}`),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div className="space-y-4">
      <PageHeader
        title="Etching Monitor"
        sub={<>New runes as they are etched onchain. {live.connected ? <span className="text-up">● Live</span> : <span className="text-faint">○ Reconnecting</span>} — updates when each block is indexed.</>}
        actions={
          <>
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search names" className="h-8 w-48 text-xs" aria-label="Search etchings" />
            <Select value={mintable} onChange={(e) => setMintable(e.target.value)} className="h-8 text-xs" aria-label="Terms filter">
              <option value="">All</option><option value="true">Open mint terms</option><option value="false">Premine only</option>
            </Select>
          </>
        }
      />
      <Card>
        {query.isError ? <ErrorState error={query.error} retry={() => query.refetch()} /> : !query.data ? <Rows n={12} /> : items.length === 0 ? <Empty title="No etchings match" /> : (
          <>
            <Table>
              <thead><tr><Th>Rune</Th><Th>Terms</Th><Th right>Premine</Th><Th right>Mints</Th><Th right>Holders</Th><Th>Etcher (commit funder)</Th><Th>Etching tx</Th><Th right>Block</Th></tr></thead>
              <tbody>
                <AnimatePresence initial={false}>
                  {items.map((r) => (
                    <motion.tr key={r.id} initial={{ opacity: 0, backgroundColor: "rgba(201,162,74,0.12)" }} animate={{ opacity: 1, backgroundColor: "rgba(0,0,0,0)" }} transition={{ duration: 1.2 }} className="hover:bg-hover/40">
                      <Td><RuneLink id={r.id} name={r.spacedName} symbol={r.symbol} className="max-w-[280px]" /></Td>
                      <Td>
                        {r.cenotaph ? <Badge tone="down">cenotaph</Badge> : r.mintable ? (
                          <span className="text-xs text-muted">{amount(r.mintAmount, r.divisibility)} × {r.cap ? compact(Number(r.cap)) : "∞"} {r.mintOpen ? <Badge tone="up">open</Badge> : <Badge>closed</Badge>}</span>
                        ) : <Badge>premine only</Badge>}
                      </Td>
                      <Td right>{Number(r.premine) > 0 ? <span title={pct(Number(r.premine) / Math.max(1, Number(r.maxSupply)), 1) + " of max"}>{amount(r.premine, r.divisibility)}</span> : "—"}</Td>
                      <Td right>{r.mintable ? int(Number(r.mints)) : "—"}</Td>
                      <Td right>{int(r.holders)}</Td>
                      <Td>{r.commitFunder ? <WalletLink owner={r.commitFunder} /> : <span className="text-xs text-faint">—</span>}</Td>
                      <Td><TxLink txid={r.etchingTx} /></Td>
                      <Td right><div className="tnum text-xs">{int(r.block)}</div><div className="text-[11px] text-faint">{etchedAgo(r)}</div></Td>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              </tbody>
            </Table>
            {query.hasNextPage && <div className="mt-3 flex justify-center"><Button size="sm" loading={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>Load older etchings</Button></div>}
          </>
        )}
      </Card>
    </div>
  );
}
