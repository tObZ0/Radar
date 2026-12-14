"use client";
import type { ActivityItem } from "@/lib/types";
import { ago } from "@/lib/format";
import { Amount, KindBadge, RuneLink, TxLink, WalletLink } from "./entities";
import { Table, Td, Th } from "./ui";

/** Rune transactions. Amounts are rune quantities moved, never BTC value. */
export function ActivityTable({ items, showRune = true, own }: { items: (ActivityItem & { ownDelta?: string })[]; showRune?: boolean; own?: boolean }) {
  return (
    <Table>
      <thead>
        <tr>
          <Th>Tx</Th>
          {showRune && <Th>Rune</Th>}
          <Th>Type</Th>
          <Th right>{own ? "Balance change" : "Amount"}</Th>
          <Th>From → To</Th>
          <Th right>Block</Th>
        </tr>
      </thead>
      <tbody>
        {items.map((t) => {
          const created = BigInt(t.minted) + BigInt(t.premine);
          const value = own && t.ownDelta ? t.ownDelta : t.kind === "mint" || t.kind === "etch" ? created.toString() : t.kind === "burn" ? t.burned : t.moved;
          const senders = t.deltas.filter((d) => d.delta.startsWith("-"));
          const receivers = t.deltas.filter((d) => !d.delta.startsWith("-"));
          return (
            <tr key={`${t.txid}:${t.runeId}`} className="hover:bg-hover/40">
              <Td><TxLink txid={t.txid} /></Td>
              {showRune && <Td><RuneLink id={t.runeId} name={t.spacedName} symbol={t.symbol} className="max-w-[260px]" /></Td>}
              <Td><KindBadge kind={t.kind} /></Td>
              <Td right>
                <Amount raw={value} divisibility={t.divisibility} symbol={t.symbol} signed={own} />
                {!own && t.shareOfSupply >= 0.0001 && <div className="text-[11px] text-faint">{(t.shareOfSupply * 100).toFixed(2)}% of supply</div>}
              </Td>
              <Td>
                <div className="flex items-center gap-1.5 text-xs text-faint">
                  {senders[0] ? <WalletLink owner={senders[0].owner} /> : <span>{t.kind === "mint" || t.kind === "etch" ? "new supply" : "—"}</span>}
                  {senders.length > 1 && <span>+{senders.length - 1}</span>}
                  <span>→</span>
                  {receivers[0] ? <WalletLink owner={receivers[0].owner} /> : <span>{t.kind === "burn" ? "burned" : "—"}</span>}
                  {receivers.length > 1 && <span>+{receivers.length - 1}</span>}
                </div>
              </Td>
              <Td right>
                <div className="tnum text-xs">{t.height.toLocaleString("en-US")}</div>
                <div className="text-[11px] text-faint">{ago(t.time)}</div>
              </Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
