"use client";
import type { NetFlows, Whales } from "@/lib/types";
import { pct } from "@/lib/format";
import { Amount, RuneLink, TxLink, WalletLink } from "./entities";
import { Empty, Table, Td, Th } from "./ui";

export function NetFlowTable({ data, direction, showRune = true }: { data: NetFlows; direction: "in" | "out"; showRune?: boolean }) {
  if (!data.items.length) return <Empty title={direction === "in" ? "No net accumulation in this window" : "No net distribution in this window"} />;
  return (
    <Table>
      <thead><tr><Th>Wallet</Th>{showRune && <Th>Rune</Th>}<Th right>Net {direction === "in" ? "acquired" : "sent"}</Th><Th right>Of supply</Th><Th right>Txs</Th><Th right>Balance now</Th><Th>Latest tx</Th></tr></thead>
      <tbody>
        {data.items.map((r) => (
          <tr key={r.owner + r.runeId} className="hover:bg-hover/40">
            <Td><WalletLink owner={r.owner} /></Td>
            {showRune && <Td><RuneLink id={r.runeId} name={r.spacedName} showId={false} className="max-w-[200px]" /></Td>}
            <Td right><Amount raw={r.net} divisibility={r.divisibility} signed /></Td>
            <Td right>{pct(Math.abs(r.share))}</Td>
            <Td right>{r.txs}</Td>
            <Td right><Amount raw={r.balance} divisibility={r.divisibility} /></Td>
            <Td><TxLink txid={r.lastTx} /></Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

export function WhaleTable({ data, showRune = true }: { data: Whales; showRune?: boolean }) {
  if (!data.items.length) return <Empty title="No large transfers in this window" />;
  return (
    <Table>
      <thead><tr><Th>Tx</Th>{showRune && <Th>Rune</Th>}<Th right>Moved</Th><Th right>Of supply</Th><Th>Largest sender → receiver</Th></tr></thead>
      <tbody>
        {data.items.map((t) => {
          const s = t.deltas.find((d) => d.delta.startsWith("-"));
          const r = [...t.deltas].reverse().find((d) => !d.delta.startsWith("-"));
          return (
            <tr key={t.txid + t.runeId} className="hover:bg-hover/40">
              <Td><TxLink txid={t.txid} /></Td>
              {showRune && <Td><RuneLink id={t.runeId} name={t.spacedName} symbol={t.symbol} showId={false} className="max-w-[200px]" /></Td>}
              <Td right><Amount raw={t.moved} divisibility={t.divisibility} symbol={t.symbol} /></Td>
              <Td right>{pct(t.shareOfSupply)}</Td>
              <Td><div className="flex items-center gap-1.5 text-faint">{s ? <WalletLink owner={s.owner} /> : "—"}<span>→</span>{r ? <WalletLink owner={r.owner} /> : "—"}</div></Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
