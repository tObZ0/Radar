"use client";
import { useState } from "react";
import { Inbox } from "lucide-react";
import { useWriteContract } from "wagmi";
import { settlementAbi } from "@darkpool/chain";
import { orderFromWire } from "@darkpool/sdk";
import { useDeployment } from "@/lib/hooks";
import { useOrders } from "@/lib/orders";
import type { HistoryItem } from "@/lib/history";
import { ago, fmtAmount, fmtPriceX18 } from "@/lib/format";
import { Badge, Button, Empty, Panel, PanelHeader, Table } from "../ui";
import { ChainGate, UnlockGate } from "../gates";
import { TxLink } from "./tx";

const TERMINAL = ["filled", "rejected", "expired", "cancelled"];

export function stateTone(s?: string) {
  if (s === "filled") return "buy" as const;
  if (s === "partially_filled" || s === "open") return "accent" as const;
  if (s === "rejected" || s === "cancelled" || s === "expired") return "sell" as const;
  return "neutral" as const;
}

export function OrderRow({ i, showActions = true }: { i: HistoryItem; showActions?: boolean }) {
  const { dep } = useDeployment();
  const { cancelOffchain, markCancelTx } = useOrders();
  const { writeContractAsync, isPending } = useWriteContract();
  const [busy, setBusy] = useState(false);
  const o = orderFromWire(i.order as unknown as Record<string, unknown>);
  const isBuy = i.side === "buy";
  const size = isBuy ? (o.maxBuyAmount || o.minBuyAmount) : o.sellAmount;
  const limitX18 = isBuy ? (o.sellAmount * 10n ** 18n) / o.minBuyAmount : (o.minBuyAmount * 10n ** 18n) / o.sellAmount;
  const st = i.lastStatus;
  const filledBase = st ? (isBuy ? BigInt(st.received) : BigInt(st.sold)) : 0n;
  const live = !TERMINAL.includes(st?.state ?? "");
  const expired = Number(o.expiry) * 1000 < Date.now();
  const state = st?.state ?? (expired ? "expired" : "pending");

  const cancelOnchain = async () => {
    if (!dep) return;
    const tx = await writeContractAsync({ address: dep.settlement, abi: settlementAbi, functionName: "cancel", args: [[i.orderHash]] });
    markCancelTx(i, tx);
  };

  return (
    <tr className="align-middle">
      <td className="px-4 py-2.5"><Badge tone={isBuy ? "buy" : "sell"}>{i.side}</Badge>{i.label && <span className="ml-2 text-[11px] text-faint">{i.label}</span>}{i.kind === "otc" && <Badge className="ml-2">OTC</Badge>}</td>
      <td className="num px-4 py-2.5">{fmtAmount(size, 18, 4)}</td>
      <td className="num px-4 py-2.5">{fmtPriceX18(limitX18)}</td>
      <td className="num px-4 py-2.5">{fmtAmount(filledBase, 18, 4)}{st?.lastPriceX18 && <span className="text-faint"> @ {fmtPriceX18(st.lastPriceX18)}</span>}</td>
      <td className="px-4 py-2.5"><Badge tone={stateTone(state)} title={st?.reason}>{state.replace("_", " ")}</Badge>{st?.reason && state !== "filled" && <div className="mt-1 max-w-[220px] truncate text-[11px] text-faint" title={st.reason}>{st.reason}</div>}</td>
      <td className="px-4 py-2.5 text-xs text-muted">{ago(i.createdAt)}</td>
      <td className="px-4 py-2.5 text-xs">{st?.lastTxHash ? <TxLink hash={st.lastTxHash} chainId={i.chainId} /> : i.cancelTx ? <TxLink hash={i.cancelTx} chainId={i.chainId} /> : <span className="text-faint">—</span>}</td>
      {showActions && (
        <td className="px-4 py-2.5 text-right">
          {live && !expired && i.kind === "batch" && (
            <div className="flex justify-end gap-1">
              <Button size="sm" variant="ghost" loading={busy} title="Fast: asks the matcher to drop the order. Trusts the matcher." onClick={async () => { setBusy(true); try { await cancelOffchain(i); } finally { setBusy(false); } }}>Cancel</Button>
              <Button size="sm" variant="danger" loading={isPending} title="Trustless: marks the order hash cancelled on-chain (reveals only the hash)." onClick={cancelOnchain}>On-chain</Button>
            </div>
          )}
        </td>
      )}
    </tr>
  );
}

export function MyOrders({ className, filter = "all", title = "My orders" }: { className?: string; filter?: "open" | "all" | "filled"; title?: string }) {
  return (
    <Panel className={className}>
      <PanelHeader title={title} subtitle="Decrypted in your browser with your view key. The server stores only ciphertext." />
      <ChainGate compact>
        <UnlockGate compact>
          <List filter={filter} />
        </UnlockGate>
      </ChainGate>
    </Panel>
  );
}

function List({ filter }: { filter: "open" | "all" | "filled" }) {
  const { items, loading } = useOrders();
  const rows = items.filter((i) => {
    const s = i.lastStatus?.state;
    if (filter === "open") return !TERMINAL.includes(s ?? "");
    if (filter === "filled") return BigInt(i.lastStatus?.sold ?? "0") > 0n;
    return true;
  });
  if (loading) return <div className="p-6 text-center text-sm text-muted">Decrypting history…</div>;
  if (!rows.length) {
    return (
      <Empty icon={<Inbox className="size-4" />} title={filter === "filled" ? "No executions yet" : "No orders yet"}>
        {filter === "filled" ? "Fills appear here after the batch that matched them settles on-chain." : "Orders you submit from this browser appear here. Other devices recover them from your encrypted backup after you unlock."}
      </Empty>
    );
  }
  return (
    <Table head={["Side", "Size", "Limit", "Filled", "Status", "Placed", "Tx", ""]}>
      {rows.map((i) => <OrderRow key={i.handle} i={i} />)}
    </Table>
  );
}
