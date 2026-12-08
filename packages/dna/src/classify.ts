import type { AssetDelta, AssetRef, ClassifiedTx, NetworkContext, Swap, TxCategory, WalletHistory } from "./types";
import { lc, toUnits } from "./util";

export const ZERO = "0x0000000000000000000000000000000000000000";

export function nativeAsset(n: NetworkContext): AssetRef {
  return { address: "native", symbol: n.nativeSymbol, decimals: 18, kind: "native" };
}

export const isQuote = (a: AssetRef) => a.kind !== "token";

export interface ClassifyResult {
  txs: ClassifiedTx[];
  swaps: Swap[];
  unknownDecimalsTokens: string[];
}

interface Leg {
  asset: AssetRef;
  amount: number; // signed
  counterparty: string;
  mint?: boolean;
}

/**
 * Step 1 of the analysis: group every raw leg (external value, internal value,
 * ERC-20 transfer) by transaction hash, net the wallet's balance change per
 * asset, and classify the transaction from that net change.
 *
 * A swap is any successful transaction in which the wallet's balance of one
 * asset decreases and of another increases. ETH↔WETH with matching amounts is
 * a wrap/unwrap, not a trade.
 */
export function classifyHistory(h: WalletHistory): ClassifyResult {
  const w = lc(h.wallet);
  const n = h.network;
  const native = nativeAsset(n);
  const wrapped = n.wrappedNative ? lc(n.wrappedNative) : undefined;
  const stables = new Map(n.stablecoins.map((s) => [lc(s.address), s]));
  const unknownDecimals = new Set<string>();

  const groups = new Map<string, { ts: number; block: number; legs: Leg[]; tx?: (typeof h.txs)[number] }>();
  const group = (hash: string, ts: number, block: number) => {
    const k = lc(hash);
    let g = groups.get(k);
    if (!g) {
      g = { ts, block, legs: [] };
      groups.set(k, g);
    }
    return g;
  };

  for (const t of h.txs) {
    const g = group(t.hash, t.timestamp, t.blockNumber);
    g.tx = t;
    if (t.status === "failed") continue;
    const v = toUnits(t.value, 18);
    if (v === 0) continue;
    const from = lc(t.from);
    const to = t.to ? lc(t.to) : "";
    if (from === w && to !== w) g.legs.push({ asset: native, amount: -v, counterparty: to });
    else if (to === w && from !== w) g.legs.push({ asset: native, amount: v, counterparty: from });
  }

  for (const t of h.internalTransfers) {
    const g = group(t.hash, t.timestamp, t.blockNumber);
    const v = toUnits(t.value, 18);
    if (v === 0) continue;
    const from = lc(t.from);
    const to = lc(t.to);
    if (to === w && from !== w) g.legs.push({ asset: native, amount: v, counterparty: from });
    else if (from === w && to !== w) g.legs.push({ asset: native, amount: -v, counterparty: to });
  }

  for (const t of h.tokenTransfers) {
    const token = lc(t.token);
    const st = stables.get(token);
    const decimals = t.decimals ?? st?.decimals;
    if (decimals === undefined || decimals === null || Number.isNaN(decimals)) {
      unknownDecimals.add(token);
      continue;
    }
    const kind = token === wrapped ? "wrapped-native" : st ? "stable" : "token";
    const asset: AssetRef = { address: token, symbol: t.symbol || st?.symbol || token.slice(0, 8), name: t.name, decimals, kind };
    const v = toUnits(t.value, decimals);
    if (v === 0) continue;
    const from = lc(t.from);
    const to = lc(t.to);
    if (from === to) continue;
    const g = group(t.hash, t.timestamp, t.blockNumber);
    if (to === w) g.legs.push({ asset, amount: v, counterparty: from, mint: from === ZERO });
    else if (from === w) g.legs.push({ asset, amount: -v, counterparty: to });
  }

  const txs: ClassifiedTx[] = [];
  const swaps: Swap[] = [];

  // Routed-sell payouts (see routed.ts), grouped by transaction.
  const payouts = new Map<string, NonNullable<WalletHistory["payouts"]>>();
  for (const p of h.payouts ?? []) {
    const k = lc(p.hash);
    payouts.set(k, [...(payouts.get(k) ?? []), p]);
  }
  const payoutAsset = (p: NonNullable<WalletHistory["payouts"]>[number]): AssetRef => {
    if (p.asset === "native") return native;
    const st = stables.get(p.asset);
    return { address: p.asset, symbol: p.symbol || st?.symbol || p.asset.slice(0, 8), decimals: p.decimals, kind: p.asset === wrapped ? "wrapped-native" : "stable" };
  };

  for (const [hash, g] of groups) {
    const net = new Map<string, AssetDelta>();
    for (const l of g.legs) {
      const d = net.get(l.asset.address) ?? { asset: l.asset, amount: 0 };
      d.amount += l.amount;
      net.set(l.asset.address, d);
    }
    // Drop numerical dust left after netting.
    const gross = new Map<string, number>();
    for (const l of g.legs) gross.set(l.asset.address, (gross.get(l.asset.address) ?? 0) + Math.abs(l.amount));
    const deltas = [...net.values()].filter((d) => Math.abs(d.amount) > (gross.get(d.asset.address) ?? 0) * 1e-9 && d.amount !== 0);
    const pos = deltas.filter((d) => d.amount > 0);
    const neg = deltas.filter((d) => d.amount < 0);
    const initiated = g.tx ? lc(g.tx.from) === w : false;
    const feeNative = g.tx && initiated && g.tx.fee ? toUnits(g.tx.fee, 18) : null;

    let category: TxCategory;
    if (g.tx?.status === "failed") category = "failed";
    else if (pos.length && neg.length) {
      const isWrap =
        pos.length === 1 &&
        neg.length === 1 &&
        ((neg[0]!.asset.kind === "native" && pos[0]!.asset.kind === "wrapped-native") ||
          (neg[0]!.asset.kind === "wrapped-native" && pos[0]!.asset.kind === "native")) &&
        Math.abs(Math.abs(neg[0]!.amount) - pos[0]!.amount) <= pos[0]!.amount * 1e-6;
      category = isWrap ? (pos[0]!.asset.kind === "wrapped-native" ? "wrap" : "unwrap") : "swap";
    } else if (pos.length) category = g.legs.some((l) => l.mint && l.amount > 0) ? "mint" : "transfer_in";
    else if (neg.length) category = "transfer_out";
    else category = "contract_call";

    // A token sent into a router whose proceeds were paid to another address is a sell.
    let routed: { bought: AssetDelta[]; to: string } | null = null;
    const paid = payouts.get(hash);
    if (category === "transfer_out" && initiated && paid?.length && neg.length === 1 && neg[0]!.asset.kind === "token") {
      const byAsset = new Map<string, AssetDelta>();
      const byRecipient = new Map<string, number>();
      const primary = payoutAsset(paid[0]!).address;
      for (const p of paid) {
        const asset = payoutAsset(p);
        const v = toUnits(p.value, p.decimals);
        if (!(v > 0)) continue;
        const d = byAsset.get(asset.address) ?? { asset, amount: 0 };
        d.amount += v;
        byAsset.set(asset.address, d);
        if (asset.address === primary) byRecipient.set(p.to, (byRecipient.get(p.to) ?? 0) + v);
      }
      const top = [...byRecipient.entries()].sort((a, b) => b[1] - a[1])[0];
      if (byAsset.size && top) {
        routed = { bought: [...byAsset.values()], to: top[0] };
        category = "swap";
      }
    }

    const counterparties = [...new Set(g.legs.map((l) => l.counterparty).filter((c) => c && c !== w))];
    const ctx: ClassifiedTx = {
      hash,
      timestamp: g.ts,
      blockNumber: g.block,
      category,
      initiatedByWallet: initiated,
      deltas,
      counterparties,
      method: g.tx?.method,
      feeNative,
    };
    txs.push(ctx);
    if (category === "swap") {
      swaps.push({
        hash,
        timestamp: g.ts,
        blockNumber: g.block,
        sold: neg.map((d) => ({ asset: d.asset, amount: -d.amount })),
        bought: routed ? routed.bought : pos.map((d) => ({ asset: d.asset, amount: d.amount })),
        ...(routed ? { proceedsTo: routed.to } : {}),
      });
    }
  }

  txs.sort((a, b) => a.timestamp - b.timestamp || a.blockNumber - b.blockNumber);
  swaps.sort((a, b) => a.timestamp - b.timestamp || a.blockNumber - b.blockNumber);
  return { txs, swaps, unknownDecimalsTokens: [...unknownDecimals] };
}
