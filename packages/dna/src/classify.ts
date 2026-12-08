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
  /** Look-alike tokens (address poisoning) whose transfers were ignored. */
  spoofTokens: string[];
}

// Latin look-alikes used by address-poisoning tokens (Cyrillic and Greek capitals and lower case).
const HOMOGLYPHS: Record<string, string> = {
  "А": "A", "В": "B", "С": "C", "Е": "E", "Н": "H", "І": "I", "Ј": "J", "К": "K", "М": "M", "О": "O", "Р": "P", "Ѕ": "S", "Т": "T", "Х": "X", "У": "Y",
  "а": "A", "с": "C", "е": "E", "і": "I", "о": "O", "р": "P", "ѕ": "S", "т": "T", "х": "X", "у": "Y",
  "Α": "A", "Β": "B", "Ε": "E", "Η": "H", "Ι": "I", "Κ": "K", "Μ": "M", "Ν": "N", "Ο": "O", "Ρ": "P", "Τ": "T", "Υ": "Y", "Χ": "X", "Ζ": "Z",
  "ο": "O", "τ": "T", "υ": "Y", "ν": "V",
};

/**
 * True for a token whose symbol uses non-ASCII look-alike characters to imitate
 * the network's native, wrapped-native or stablecoin symbol (e.g. "UСDT" with a
 * Cyrillic С), allowing one substituted letter, or an ERC-20 named exactly like the
 * native coin. Such tokens emit forged transfers to poison address books; they
 * are never real holdings or counterparties.
 */
export function isSpoofSymbol(symbol: string | undefined, n: NetworkContext): boolean {
  if (!symbol) return false;
  const norm = (x: string) => x.toUpperCase().replace(/[^A-Z0-9]/g, "");
  // An ERC-20 named exactly like the native coin is never the native coin.
  if (/^[\x20-\x7e]*$/.test(symbol)) return norm(symbol) === norm(n.nativeSymbol);
  // Unmapped non-ASCII letters become "?" so they count as one substituted letter.
  const folded = [...symbol.normalize("NFKD").replace(/\p{M}/gu, "")]
    .map((c) => HOMOGLYPHS[c] ?? c)
    .join("")
    .toUpperCase()
    .replace(/[^A-Z0-9\p{L}]/gu, "")
    .replace(/[^A-Z0-9]/g, "?");
  const protectedSyms = new Set([n.nativeSymbol, `W${n.nativeSymbol}`, ...n.stablecoins.map((s) => s.symbol)].map(norm));
  // Non-ASCII is already suspicious, so one substituted letter still counts (Cyrillic С is pronounced S: "UСDT").
  const near = (a: string, b: string) => a.length === b.length && [...a].filter((c, i) => c !== b[i]).length <= 1;
  return [...protectedSyms].some((p) => p.length >= 3 && near(folded, p));
}

interface Leg {
  asset: AssetRef;
  amount: number; // signed
  counterparty: string;
  mint?: boolean;
  burn?: boolean;
}

/** Decoded method names of bridge deposits (Optimism/Base portal and bridges, Arbitrum gateways, Across, Hop, Wormhole, Stargate…). */
export const BRIDGE_METHOD = /bridge|^depositeth|deposittransaction|outboundtransfer|sendtol2|depositv3|depositerc20|relaytokens|transfertokens|sendfrom|swapandbridge/i;

const symKey = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
/** "aEthUSDC" contains "USDC"; "stETH" contains "ETH" (wrapped native counts as native). */
const receiptOf = (receipt: AssetRef, base: AssetRef) => {
  const r = symKey(receipt.symbol);
  const b = symKey(base.symbol);
  const unwrapped = base.kind === "wrapped-native" && b.startsWith("W") ? b.slice(1) : b;
  return unwrapped.length >= 2 && r !== b && (r.includes(b) || r.includes(unwrapped));
};

/**
 * Deposit: the only asset received is minted (from the zero address) by the
 * contract that took every asset sent, i.e. a receipt token (aTokens, vault
 * shares, stETH, Uniswap v2 LP). Withdraw: the reverse, a receipt burned and
 * assets paid out by its contract. A single-asset flow also needs the receipt
 * symbol to contain the asset's symbol, so bonding-curve token launches (also
 * minted on purchase) stay buys.
 */
function receiptFlow(legs: Leg[], pos: AssetDelta[], neg: AssetDelta[]): "deposit" | "withdraw" | null {
  if (pos.length === 1) {
    const r = pos[0]!.asset;
    const minted = legs.some((l) => l.asset.address === r.address && l.amount > 0 && l.mint) && legs.every((l) => l.asset.address !== r.address || l.amount < 0 || l.mint);
    const intoReceipt = legs.filter((l) => l.amount < 0).every((l) => l.counterparty === r.address);
    if (minted && intoReceipt && r.kind === "token" && (neg.length >= 2 || receiptOf(r, neg[0]!.asset))) return "deposit";
  }
  if (neg.length === 1) {
    const r = neg[0]!.asset;
    const burned = legs.filter((l) => l.asset.address === r.address && l.amount < 0).every((l) => l.burn);
    const fromReceipt = legs.filter((l) => l.amount > 0).every((l) => l.counterparty === r.address);
    if (burned && fromReceipt && r.kind === "token" && (pos.length >= 2 || receiptOf(r, pos[0]!.asset))) return "withdraw";
  }
  return null;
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
  const spoof = new Set<string>();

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
    if (!st && token !== wrapped && isSpoofSymbol(t.symbol, n)) {
      spoof.add(token);
      continue;
    }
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
    else if (from === w) g.legs.push({ asset, amount: -v, counterparty: to, burn: to === ZERO });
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
      category = isWrap ? (pos[0]!.asset.kind === "wrapped-native" ? "wrap" : "unwrap") : (receiptFlow(g.legs, pos, neg) ?? "swap");
    } else if (pos.length) category = g.legs.some((l) => l.mint && l.amount > 0) ? "mint" : "transfer_in";
    else if (neg.length) category = initiated && BRIDGE_METHOD.test(g.tx?.method ?? "") ? "bridge_out" : "transfer_out";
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
  return { txs, swaps, unknownDecimalsTokens: [...unknownDecimals], spoofTokens: [...spoof] };
}
