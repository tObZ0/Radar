"use client";
/**
 * Private order lifecycle on the client:
 *  sign (EIP-712) → seal (HPKE to the on-chain matcher key) → POST ciphertext → poll encrypted status → decrypt locally.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAccount, useSignTypedData } from "wagmi";
import type { Address, Hex } from "viem";
import { fromHex, randomBytes, toHex } from "@darkpool/crypto";
import {
  cancelTypedData, limitAmounts, openStatus, orderHash, orderToWire, orderTypedData, sealCancel, sealOrder, ZERO_ADDRESS,
  type Order, type SealedStatus,
} from "@darkpool/sdk";
import { api } from "./api";
import { usePrivateSession } from "./session";
import { useDeployment, useMatcher } from "./hooks";
import { loadHistory, saveHistory, type HistoryItem } from "./history";
import { useReadContract } from "wagmi";
import { settlementAbi } from "@darkpool/chain";

export interface OrderParams {
  side: "buy" | "sell";
  size: string;
  limitPrice: string;
  expirySec: number;
  minFillPct: number; // 0..100 of each slice
  slices: number; // 1 = single order; >1 = split into independent orders (conceal size / TWAP)
  maxPerBatchPct: number; // 0 = unlimited; % of slice per batch
  minIntervalSec: number; // TWAP pacing between fills
}

interface Ctx {
  items: HistoryItem[];
  loading: boolean;
  submit: (p: OrderParams) => Promise<HistoryItem[]>;
  cancelOffchain: (item: HistoryItem) => Promise<void>;
  markCancelTx: (item: HistoryItem, tx: Hex) => void;
  addOtc: (item: HistoryItem) => void;
}

const OrdersCtx = createContext<Ctx | null>(null);

export function OrdersProvider({ children }: { children: React.ReactNode }) {
  const { keys } = usePrivateSession();
  const { address } = useAccount();
  const { dep, tokens, chainId } = useDeployment();
  const matcher = useMatcher();
  const { signTypedDataAsync } = useSignTypedData();
  const epoch = useReadContract({ address: dep?.settlement, abi: settlementAbi, functionName: "makerEpoch", args: address ? [address] : undefined, query: { enabled: Boolean(dep && address) } });
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => {
    if (!keys) { setItems([]); return; }
    setLoading(true);
    loadHistory(keys).then((h) => setItems(h.filter((i) => i.chainId === chainId))).finally(() => setLoading(false));
  }, [keys, chainId]);

  const persist = useCallback(async (next: HistoryItem[]) => {
    setItems(next);
    if (keys) {
      const all = await loadHistory(keys);
      const others = all.filter((i) => i.chainId !== chainId);
      await saveHistory(keys, [...others, ...next]);
    }
  }, [keys, chainId]);

  // Poll encrypted statuses and decrypt locally.
  useEffect(() => {
    if (!keys || !dep) return;
    let stop = false;
    const tick = async () => {
      const live = itemsRef.current.filter((i) => i.kind === "batch" && !["filled", "rejected", "expired", "cancelled"].includes(i.lastStatus?.state ?? ""));
      if (!live.length) return;
      const after = Object.fromEntries(live.map((i) => [i.handle, i.seq ?? 0]));
      try {
        const { statuses } = await api.post<{ statuses: SealedStatus[] }>("/v1/status", { handles: live.map((i) => i.handle), after });
        if (!statuses.length || stop) return;
        const next = [...itemsRef.current];
        for (const s of statuses) {
          const idx = next.findIndex((i) => i.handle === s.handle);
          if (idx < 0) continue;
          try {
            const st = await openStatus(keys.view, s, dep.chainId, dep.settlement);
            if ((next[idx]!.seq ?? 0) < s.seq) next[idx] = { ...next[idx]!, lastStatus: st, seq: s.seq };
          } catch { /* not for this key */ }
        }
        await persist(next);
      } catch { /* services unreachable: keep last known state */ }
    };
    const id = setInterval(tick, 2_000);
    void tick();
    return () => { stop = true; clearInterval(id); };
  }, [keys, dep, persist]);

  const submit = useCallback(async (p: OrderParams) => {
    if (!keys || !dep || !tokens || !address) throw new Error("connect and unlock first");
    const encKey = matcher.data?.encryptionKey;
    if (!encKey || /^0x0+$/.test(encKey)) throw new Error("no active matcher registered on-chain");
    const matcherKey = fromHex(encKey);
    const now = Math.floor(Date.now() / 1000);
    const slices = Math.max(1, Math.min(8, Math.floor(p.slices)));
    const total = limitAmounts({ side: p.side, size: p.size, limitPrice: p.limitPrice, baseDecimals: tokens.base.decimals, quoteDecimals: tokens.quote.decimals });
    const created: HistoryItem[] = [];
    for (let i = 0; i < slices; i++) {
      // Each slice is an independent order with its own random salt (unlinkable hashes).
      const part = (x: bigint) => (i === slices - 1 ? x - (x / BigInt(slices)) * BigInt(slices - 1) : x / BigInt(slices));
      const sellAmount = part(total.sellAmount);
      const minBuyAmount = part(total.minBuyAmount);
      const order: Order = {
        maker: address,
        sellToken: p.side === "sell" ? tokens.base.address : tokens.quote.address,
        buyToken: p.side === "sell" ? tokens.quote.address : tokens.base.address,
        sellAmount, minBuyAmount,
        maxBuyAmount: total.maxBuyAmount === 0n ? 0n : minBuyAmount,
        minFillSell: (sellAmount * BigInt(Math.round(p.minFillPct))) / 100n,
        maxFillPerBatch: p.maxPerBatchPct > 0 ? (sellAmount * BigInt(Math.round(p.maxPerBatchPct))) / 100n : 0n,
        minFillInterval: Math.max(0, Math.floor(p.minIntervalSec)),
        validAfter: 0n, expiry: BigInt(now + p.expirySec), epoch: (epoch.data as bigint | undefined) ?? 0n,
        counterparty: ZERO_ADDRESS, salt: toHex(randomBytes(32)),
      };
      const signature = await signTypedDataAsync(orderTypedData(order, dep.chainId, dep.settlement) as never);
      const env = await sealOrder({ matcherKey, chainId: dep.chainId, settlement: dep.settlement, order, signature, viewKey: keys.view.publicKey });
      await api.post("/v1/orders", env);
      created.push({
        handle: env.handle, orderHash: orderHash(order), chainId: dep.chainId, side: p.side, kind: "batch", order: orderToWire(order),
        signature, createdAt: Date.now(), label: slices > 1 ? `slice ${i + 1}/${slices}` : undefined,
      });
    }
    await persist([...created, ...itemsRef.current]);
    return created;
  }, [keys, dep, tokens, address, matcher.data, signTypedDataAsync, epoch.data, persist]);

  const cancelOffchain = useCallback(async (item: HistoryItem) => {
    if (!dep || !address || !matcher.data) throw new Error("not ready");
    const signature = await signTypedDataAsync(cancelTypedData(item.orderHash, dep.chainId, dep.settlement) as never);
    const env = await sealCancel({ matcherKey: fromHex(matcher.data.encryptionKey), chainId: dep.chainId, settlement: dep.settlement, maker: address as Address, orderHash: item.orderHash, signature });
    await api.post("/v1/orders", env);
  }, [dep, address, matcher.data, signTypedDataAsync]);

  const markCancelTx = useCallback((item: HistoryItem, tx: Hex) => {
    void persist(itemsRef.current.map((i) => (i.handle === item.handle ? { ...i, cancelTx: tx } : i)));
  }, [persist]);

  const addOtc = useCallback((item: HistoryItem) => { void persist([item, ...itemsRef.current]); }, [persist]);

  return <OrdersCtx.Provider value={{ items, loading, submit, cancelOffchain, markCancelTx, addOtc }}>{children}</OrdersCtx.Provider>;
}

export function useOrders() {
  const c = useContext(OrdersCtx);
  if (!c) throw new Error("useOrders outside OrdersProvider");
  return c;
}
