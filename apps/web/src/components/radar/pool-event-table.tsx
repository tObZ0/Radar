"use client";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { fmtNum, fmtUsd, timeAgo, units, fmtDate } from "@/lib/utils";
import { Address, ChainBadge, TxLink } from "./address";

export interface PoolEventRow {
  id: string;
  chainId: number;
  type: "SWAP" | "MINT" | "BURN";
  txHash: string;
  logIndex: number;
  blockNumber: string;
  timestamp: string;
  sender: string | null;
  recipient: string | null;
  amount0: string;
  amount1: string;
  amountUsd: number | null;
  pool: { address: string; dexId: string; kind: string; token0: string; token1: string; token0Meta: { symbol: string | null; decimals: number } | null; token1Meta: { symbol: string | null; decimals: number } | null };
}

const toneFor = { SWAP: "neutral", MINT: "green", BURN: "danger" } as const;
const labelFor = { SWAP: "Swap", MINT: "Add liquidity", BURN: "Remove liquidity" } as const;

export function PoolEventTable({ rows, showChain = true }: { rows: PoolEventRow[]; showChain?: boolean }) {
  return (
    <Table data-testid="pool-events">
      <THead>
        <tr>
          <TH>Event</TH>
          {showChain && <TH>Network</TH>}
          <TH>Pool</TH>
          <TH className="text-right">Amounts (pool view)</TH>
          <TH className="text-right">USD</TH>
          <TH>Account</TH>
          <TH>Tx</TH>
          <TH className="text-right">Age</TH>
        </tr>
      </THead>
      <TBody>
        {rows.map((e) => {
          const s0 = e.pool.token0Meta?.symbol ?? "token0";
          const s1 = e.pool.token1Meta?.symbol ?? "token1";
          const a0 = units(e.amount0, e.pool.token0Meta?.decimals ?? null);
          const a1 = units(e.amount1, e.pool.token1Meta?.decimals ?? null);
          return (
            <TR key={e.id}>
              <TD>
                <Badge tone={toneFor[e.type]}>{labelFor[e.type]}</Badge>
              </TD>
              {showChain && (
                <TD>
                  <ChainBadge chain={e.chainId} />
                </TD>
              )}
              <TD>
                <div className="text-xs">
                  {s0}/{s1} <span className="text-muted">· {e.pool.dexId}</span>
                </div>
                <Address address={e.pool.address} chain={e.chainId} kind="pool" />
              </TD>
              <TD className="num text-right text-xs">
                <div className={a0 != null && a0 < 0 ? "text-danger" : "text-ok"}>
                  {a0 != null ? `${a0 > 0 ? "+" : ""}${fmtNum(a0, 4)}` : e.amount0} {s0}
                </div>
                <div className={a1 != null && a1 < 0 ? "text-danger" : "text-ok"}>
                  {a1 != null ? `${a1 > 0 ? "+" : ""}${fmtNum(a1, 4)}` : e.amount1} {s1}
                </div>
              </TD>
              <TD className="num text-right">{e.amountUsd != null ? fmtUsd(e.amountUsd, { compact: true }) : <span className="text-xs text-muted">n/a</span>}</TD>
              <TD>
                <Address address={e.recipient ?? e.sender} chain={e.chainId} />
              </TD>
              <TD>
                <TxLink hash={e.txHash} chain={e.chainId} />
              </TD>
              <TD className="text-right text-xs text-muted" title={fmtDate(e.timestamp)}>
                {timeAgo(e.timestamp)}
              </TD>
            </TR>
          );
        })}
      </TBody>
    </Table>
  );
}
