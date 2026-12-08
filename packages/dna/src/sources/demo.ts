/**
 * DEMO DATA GENERATOR — synthetic, deterministic wallet activity.
 *
 * Everything produced here is fake. It exists so the full pipeline and UI can
 * be exercised without provider credentials or network access. Demo data only
 * ever lives on the dedicated "demo" network (chain id 9_999_001) and every
 * profile built from it carries dataMode = "demo". It is never mixed with or
 * presented as live chain data.
 */
import type { Coverage, HistInternal, HistTokenTransfer, HistTx, NeighborSnapshot, NetworkContext, PricePoint, PriceRequest, PriceSource, WalletHistory } from "../types";
import { DAY, HOUR, hashString, hourBucket, lc, priceKey, rng } from "../util";
import type { FetchOptions, HistorySource } from "./types";

export const DEMO_CHAIN_ID = 9_999_001;
export const DEMO_USDC = "0xde00000000000000000000000000000000000c0c";
export const DEMO_WETH = "0xde00000000000000000000000000000000000e7e";

export const DEMO_NETWORK: NetworkContext = {
  chainId: DEMO_CHAIN_ID,
  slug: "demo",
  name: "Demo Network (synthetic data)",
  nativeSymbol: "ETH",
  wrappedNative: DEMO_WETH,
  stablecoins: [{ address: DEMO_USDC, symbol: "USDC", decimals: 6 }],
  explorerUrl: "",
  demo: true,
};

const ROUTER = "0xde000000000000000000000000000000000a0a7e";
const HISTORY_DAYS = 540;

function hex(seed: string, len = 40): string {
  let out = "";
  let i = 0;
  while (out.length < len) out += hashString(`${seed}:${i++}`).toString(16).padStart(8, "0");
  return "0x" + out.slice(0, len);
}

/* ───────────────────────────── Market */

interface DemoToken {
  address: string;
  symbol: string;
  name: string;
  launch: number;
  base: number;
  /** cumulative log price per day since launch */
  path: number[];
  pool: string;
  winner: boolean;
  pumpDay: number;
}

const SYLL = ["ZEN", "ORA", "LUM", "KAI", "VEX", "NOV", "AER", "QUA", "MIR", "TAL", "ION", "SOL", "PYR", "ECH", "FLU", "GLY", "HEX", "JUN", "KRA", "MAG"];

const anchorDay = (now: number) => Math.floor(now / DAY) * DAY;

class DemoMarket {
  readonly tokens: DemoToken[] = [];
  readonly eth: number[] = [];
  readonly start: number;
  constructor(readonly now: number) {
    const r = rng(42);
    this.start = anchorDay(now) - (HISTORY_DAYS + 120) * DAY;
    const days = HISTORY_DAYS + 125;
    let e = Math.log(2400);
    for (let d = 0; d <= days; d++) {
      e += (r() - 0.5) * 0.06 + 0.0004;
      this.eth.push(e);
    }
    for (let i = 0; i < 48; i++) {
      const winner = r() < 0.45;
      const launch = this.start + Math.floor(r() * (days - 40)) * DAY + Math.floor(r() * 24) * HOUR;
      const pumpDay = 3 + Math.floor(r() * 18);
      const pumpSize = winner ? Math.log(2.2 + r() * 4) : Math.log(1.1 + r() * 0.4);
      let lp = 0;
      const path: number[] = [];
      for (let d = 0; d <= days; d++) {
        if (d > 0) {
          const pump = d <= pumpDay ? pumpSize / pumpDay : 0;
          const decay = d > pumpDay + 10 ? (winner ? -0.004 : -0.012) : 0;
          lp += pump + decay + (r() - 0.5) * 0.12;
        }
        path.push(lp);
      }
      const sym = SYLL[i % SYLL.length]! + SYLL[(i * 7 + 3) % SYLL.length]!.slice(0, 1) + (i >= SYLL.length ? "2" : "");
      this.tokens.push({ address: hex(`demo-token-${i}`), symbol: sym, name: `${sym} Token (demo)`, launch, base: 0.0005 + r() * 0.2, path, pool: hex(`demo-pool-${i}`), winner, pumpDay });
    }
  }
  token(addr: string) {
    return this.tokens.find((t) => t.address === addr);
  }
  ethPrice(ts: number): number {
    const d = (ts - this.start) / DAY;
    const i = Math.max(0, Math.min(this.eth.length - 2, Math.floor(d)));
    const f = Math.max(0, Math.min(1, d - i));
    return Math.exp(this.eth[i]! * (1 - f) + this.eth[i + 1]! * f);
  }
  price(t: DemoToken, ts: number): number | null {
    if (ts < t.launch) return null;
    const d = (ts - t.launch) / DAY;
    const i = Math.min(t.path.length - 2, Math.floor(d));
    const f = Math.min(1, d - i);
    return t.base * Math.exp(t.path[i]! * (1 - f) + t.path[i + 1]! * f);
  }
}

const markets = new Map<number, DemoMarket>();
function market(now: number) {
  const k = anchorDay(now);
  let m = markets.get(k);
  if (!m) {
    m = new DemoMarket(now);
    markets.set(k, m);
    if (markets.size > 4) markets.delete(markets.keys().next().value!);
  }
  return m;
}

/* ───────────────────────────── Personas */

export type DemoPersona = "smart-money" | "early-accumulator" | "momentum" | "swing" | "long-term" | "high-frequency" | "opportunist" | "distributor" | "dormant";

interface PersonaParams {
  positions: number;
  early: number; // probability of entering within days of launch
  winners: number; // probability of picking a winner token
  buys: [number, number];
  spanHours: [number, number];
  holdDays: [number, number];
  gradual: number;
  sizeUsd: [number, number];
  sizeGrowth: number;
  usdcShare: number;
  momentum: number;
  activeFromDay: number; // days ago activity starts
  activeToDay: number; // days ago activity ends
  sellBias?: number;
}

const PERSONAS: Record<DemoPersona, PersonaParams> = {
  "smart-money": { positions: 34, early: 0.8, winners: 0.85, buys: [2, 5], spanHours: [24, 96], holdDays: [6, 24], gradual: 0.7, sizeUsd: [8_000, 40_000], sizeGrowth: 0.6, usdcShare: 0.3, momentum: 0, activeFromDay: 520, activeToDay: 2 },
  "early-accumulator": { positions: 26, early: 0.75, winners: 0.6, buys: [3, 7], spanHours: [30, 240], holdDays: [10, 60], gradual: 0.5, sizeUsd: [1_500, 9_000], sizeGrowth: 0.2, usdcShare: 0.2, momentum: 0, activeFromDay: 500, activeToDay: 1 },
  momentum: { positions: 40, early: 0.05, winners: 0.5, buys: [1, 2], spanHours: [1, 6], holdDays: [0.5, 5], gradual: 0.15, sizeUsd: [2_000, 12_000], sizeGrowth: 0, usdcShare: 0.5, momentum: 0.85, activeFromDay: 360, activeToDay: 0 },
  swing: { positions: 30, early: 0.1, winners: 0.5, buys: [1, 3], spanHours: [2, 30], holdDays: [2, 25], gradual: 0.35, sizeUsd: [3_000, 15_000], sizeGrowth: 0.1, usdcShare: 0.6, momentum: 0.2, activeFromDay: 480, activeToDay: 3 },
  "long-term": { positions: 9, early: 0.2, winners: 0.6, buys: [2, 6], spanHours: [48, 600], holdDays: [150, 420], gradual: 0.6, sizeUsd: [5_000, 30_000], sizeGrowth: 0, usdcShare: 0.5, momentum: 0, activeFromDay: 530, activeToDay: 20 },
  "high-frequency": { positions: 160, early: 0.1, winners: 0.45, buys: [1, 2], spanHours: [0.1, 0.5], holdDays: [0.01, 0.4], gradual: 0.05, sizeUsd: [500, 3_000], sizeGrowth: 0, usdcShare: 0.8, momentum: 0.3, activeFromDay: 70, activeToDay: 0 },
  opportunist: { positions: 32, early: 0.3, winners: 0.4, buys: [1, 2], spanHours: [1, 10], holdDays: [0.2, 40], gradual: 0.2, sizeUsd: [200, 20_000], sizeGrowth: -0.2, usdcShare: 0.4, momentum: 0.3, activeFromDay: 400, activeToDay: 5 },
  distributor: { positions: 14, early: 0.2, winners: 0.5, buys: [2, 4], spanHours: [24, 200], holdDays: [200, 400], gradual: 0.9, sizeUsd: [10_000, 50_000], sizeGrowth: 0, usdcShare: 0.5, momentum: 0, activeFromDay: 530, activeToDay: 1, sellBias: 1 },
  dormant: { positions: 3, early: 0.1, winners: 0.4, buys: [1, 2], spanHours: [1, 10], holdDays: [5, 30], gradual: 0.1, sizeUsd: [300, 2_000], sizeGrowth: 0, usdcShare: 0.5, momentum: 0, activeFromDay: 500, activeToDay: 300 },
};

/** Curated demo wallets. Addresses are synthetic and only valid on the demo network. */
export const DEMO_WALLETS: { address: string; persona: DemoPersona; label: string }[] = (
  [
    ["smart-money", "Demo · Cluster lead"],
    ["early-accumulator", "Demo · Cluster member"],
    ["momentum", "Demo · Momentum"],
    ["swing", "Demo · Swing"],
    ["long-term", "Demo · Long-term"],
    ["high-frequency", "Demo · High-frequency"],
    ["opportunist", "Demo · Opportunist"],
    ["distributor", "Demo · Distributor"],
    ["dormant", "Demo · Dormant"],
  ] as [DemoPersona, string][]
).map(([persona, label]) => ({ address: hex(`demo-wallet-${persona}`), persona, label }));

const CLUSTER_FUNDER = hex("demo-cluster-funder");
const CLUSTER = new Set([DEMO_WALLETS[0]!.address, DEMO_WALLETS[1]!.address]);
const PERSONA_LIST = Object.keys(PERSONAS) as DemoPersona[];

export function demoPersona(address: string): DemoPersona {
  const a = lc(address);
  return DEMO_WALLETS.find((w) => w.address === a)?.persona ?? PERSONA_LIST[hashString(a) % PERSONA_LIST.length]!;
}

/* ───────────────────────────── History generation */

const units = (amount: number, decimals: number): string => {
  if (!(amount > 0)) return "0";
  const micro = BigInt(Math.round(amount * 1e6));
  return decimals >= 6 ? (micro * 10n ** BigInt(decimals - 6)).toString() : (micro / 10n ** BigInt(6 - decimals)).toString();
};

export function generateDemoHistory(wallet: string, now = Math.floor(Date.now() / 1000)): WalletHistory {
  const w = lc(wallet);
  const persona = demoPersona(w);
  const P = PERSONAS[persona];
  const m = market(now);
  const r = rng(hashString(w));
  const txs: HistTx[] = [];
  const tts: HistTokenTransfer[] = [];
  const internal: HistInternal[] = [];
  let n = 0;
  const hash = () => hex(`${w}-tx-${n++}`, 64);
  const block = (ts: number) => Math.floor((ts - m.start) / 12);
  const fee = () => units(0.0004 + r() * 0.003, 18);
  const between = ([a, b]: [number, number]) => a + r() * (b - a);
  const from = anchorDay(now) - P.activeFromDay * DAY;
  const to = now - P.activeToDay * DAY;

  // Funding
  const funder = CLUSTER.has(w) ? CLUSTER_FUNDER : hex(`demo-funder-${hashString(w) % 5}`);
  const fundTs = from - 2 * DAY;
  txs.push({ hash: hash(), blockNumber: block(fundTs), timestamp: fundTs, from: funder, to: w, value: units(20 + r() * 80, 18), status: "success" });

  const usdcIn = (ts: number, usd: number) => tts.push({ hash: hash(), blockNumber: block(ts), timestamp: ts, token: DEMO_USDC, symbol: "USDC", name: "USD Coin (demo)", decimals: 6, from: funder, to: w, value: units(usd, 6) });
  usdcIn(fundTs + HOUR, 50_000 + r() * 200_000);

  const buy = (t: DemoToken, ts: number, usd: number) => {
    const p = m.price(t, ts);
    if (!p) return;
    const amount = usd / p;
    const h = hash();
    if (r() < P.usdcShare) {
      txs.push({ hash: h, blockNumber: block(ts), timestamp: ts, from: w, to: ROUTER, value: "0", status: "success", method: "swapExactTokensForTokens", fee: fee() });
      tts.push({ hash: h, blockNumber: block(ts), timestamp: ts, logIndex: 0, token: DEMO_USDC, symbol: "USDC", decimals: 6, from: w, to: t.pool, value: units(usd, 6) });
    } else {
      txs.push({ hash: h, blockNumber: block(ts), timestamp: ts, from: w, to: ROUTER, value: units(usd / m.ethPrice(ts), 18), status: "success", method: "swapExactETHForTokens", fee: fee() });
    }
    tts.push({ hash: h, blockNumber: block(ts), timestamp: ts, logIndex: 1, token: t.address, symbol: t.symbol, name: t.name, decimals: 18, from: t.pool, to: w, value: units(amount, 18) });
    return amount;
  };
  const sell = (t: DemoToken, ts: number, amount: number) => {
    const p = m.price(t, ts);
    if (!p || amount <= 0) return;
    const usd = amount * p * 0.997;
    const h = hash();
    txs.push({ hash: h, blockNumber: block(ts), timestamp: ts, from: w, to: ROUTER, value: "0", status: "success", method: r() < 0.5 ? "swapExactTokensForETH" : "swapExactTokensForTokens", fee: fee() });
    tts.push({ hash: h, blockNumber: block(ts), timestamp: ts, logIndex: 0, token: t.address, symbol: t.symbol, name: t.name, decimals: 18, from: w, to: t.pool, value: units(amount, 18) });
    if (txs[txs.length - 1]!.method === "swapExactTokensForETH") internal.push({ hash: h, blockNumber: block(ts), timestamp: ts, from: ROUTER, to: w, value: units(usd / m.ethPrice(ts), 18) });
    else tts.push({ hash: h, blockNumber: block(ts), timestamp: ts, logIndex: 1, token: DEMO_USDC, symbol: "USDC", decimals: 6, from: t.pool, to: w, value: units(usd, 6) });
  };

  // Cluster members follow a shared schedule of (token, time) entries with small jitter.
  const shared = CLUSTER.has(w) ? rng(777) : null;
  const tokensByLaunch = [...m.tokens].sort((a, b) => a.launch - b.launch);

  for (let i = 0; i < P.positions; i++) {
    const rr = shared && i % 2 === 0 ? shared : r;
    const wantWinner = rr() < P.winners;
    const candidates = tokensByLaunch.filter((t) => t.winner === wantWinner && t.launch < to - DAY && t.launch + 200 * DAY > from);
    const pool = candidates.length ? candidates : tokensByLaunch.filter((t) => t.launch < to - DAY);
    const t = pool[Math.floor(rr() * pool.length)]!;
    let entry: number;
    if (rr() < P.early) entry = t.launch + (0.3 + rr() * 6) * DAY;
    else if (rr() < P.momentum) {
      // first day after launch where the 7d move exceeded +25%
      const d = t.path.findIndex((v, k) => k >= 7 && v - t.path[k - 7]! > Math.log(1.25) && t.launch + k * DAY > from);
      entry = d > 0 ? t.launch + d * DAY + rr() * 12 * HOUR : t.launch + (5 + rr() * 60) * DAY;
    } else entry = Math.max(from, t.launch + DAY) + rr() * Math.max(DAY, to - Math.max(from, t.launch + DAY));
    if (shared && i % 2 === 0) entry += (r() - 0.5) * 50 * 60; // ±25 min jitter between cluster members
    entry = Math.max(entry, from, t.launch + HOUR);
    if (entry > to) continue;
    const progress = (entry - from) / Math.max(1, to - from);
    const size = between(P.sizeUsd) * (1 + P.sizeGrowth * progress);
    const nBuys = Math.round(between(P.buys));
    const span = between(P.spanHours) * HOUR;
    let held = 0;
    let last = entry;
    for (let b = 0; b < nBuys; b++) {
      const ts = Math.floor(entry + (nBuys > 1 ? (span * b) / (nBuys - 1) : 0));
      if (ts > now) break;
      held += buy(t, ts, size / nBuys) ?? 0;
      last = ts;
    }
    if (!held) continue;
    // Exit timing: winners are sold near the pump peak by skilled personas
    let exit = last + between(P.holdDays) * DAY;
    if (t.winner && (persona === "smart-money" || persona === "early-accumulator") && r() < 0.7) exit = t.launch + (t.pumpDay + r() * 4) * DAY;
    if (P.sellBias) exit = Math.min(exit, now - r() * 80 * DAY);
    exit = Math.max(exit, last + 10 * 60);
    if (exit > now - HOUR) continue; // still open
    if (r() < P.gradual) {
      const k = 3 + Math.floor(r() * 3);
      const gap = (0.3 + r() * 2) * DAY;
      for (let s = 0; s < k; s++) {
        const ts = Math.floor(exit + s * gap);
        if (ts > now - HOUR) break;
        sell(t, ts, held / k);
      }
    } else sell(t, Math.floor(exit), held);
  }

  // Direct transfers: cluster members move funds between each other.
  if (CLUSTER.has(w)) {
    for (const other of CLUSTER) {
      if (other === w) continue;
      for (let k = 0; k < 4; k++) {
        const ts = from + Math.floor(r() * (to - from));
        const out = r() < 0.5;
        txs.push({ hash: hash(), blockNumber: block(ts), timestamp: ts, from: out ? w : other, to: out ? other : w, value: units(1 + r() * 10, 18), status: "success" });
      }
    }
  }
  for (let k = 0; k < 6; k++) {
    const ts = from + Math.floor(r() * (to - from));
    const cp = hex(`demo-cp-${hashString(w) % 7}-${k % 3}`);
    txs.push({ hash: hash(), blockNumber: block(ts), timestamp: ts, from: w, to: cp, value: units(0.2 + r() * 3, 18), status: "success", fee: fee() });
  }
  // Unsolicited airdrops (should be ignored by trading metrics)
  for (let k = 0; k < 3; k++) {
    const ts = from + Math.floor(r() * (to - from));
    tts.push({ hash: hash(), blockNumber: block(ts), timestamp: ts, token: hex(`demo-spam-${k}`), symbol: `CLAIM${k}`, decimals: 18, from: hex(`demo-spammer-${k}`), to: w, value: units(1000, 18) });
  }
  // Approvals
  for (let k = 0; k < 4; k++) {
    const ts = from + Math.floor(r() * (to - from));
    txs.push({ hash: hash(), blockNumber: block(ts), timestamp: ts, from: w, to: DEMO_USDC, value: "0", status: "success", method: "approve", fee: fee() });
  }

  const desc = <T extends { timestamp: number }>(xs: T[]) => xs.filter((x) => x.timestamp <= now).sort((a, b) => b.timestamp - a.timestamp);
  const all = [...txs, ...tts, ...internal].map((x) => x.timestamp);
  const coverage: Coverage = {
    complete: true,
    providers: ["demo-generator"],
    fetchedAt: now,
    oldestTimestamp: Math.min(...all),
    newestTimestamp: Math.max(...all),
    truncated: { txs: false, tokenTransfers: false, internal: false },
    counts: { txs: txs.length, tokenTransfers: tts.length, internal: internal.length },
    notes: ["DEMO DATA: synthetic activity generated for demonstration. Not real on-chain data."],
  };
  return { wallet: w, network: DEMO_NETWORK, txs: desc(txs), tokenTransfers: desc(tts), internalTransfers: desc(internal), coverage };
}

export class DemoHistorySource implements HistorySource {
  readonly name = "demo";
  constructor(private readonly now?: () => number) {}
  supports(n: NetworkContext) {
    return n.chainId === DEMO_CHAIN_ID;
  }
  async fetch(wallet: string, _n: NetworkContext, opts: FetchOptions = {}): Promise<WalletHistory> {
    const h = generateDemoHistory(wallet, this.now?.());
    await opts.onProgress?.({ stream: "demo", page: 1, items: h.txs.length + h.tokenTransfers.length });
    return h;
  }
  async neighbor(address: string): Promise<NeighborSnapshot> {
    const a = lc(address);
    const isWallet = DEMO_WALLETS.some((d) => d.address === a);
    if (!isWallet) return { address: a, funder: null, tokenReceipts: [], counterparties: [], isContract: null };
    const h = generateDemoHistory(a, this.now?.());
    const fund = [...h.txs].reverse().find((t) => t.to === a && t.value !== "0");
    return {
      address: a,
      funder: fund ? { address: fund.from, hash: fund.hash, timestamp: fund.timestamp } : null,
      tokenReceipts: h.tokenTransfers.filter((t) => t.to === a).slice(0, 200).map((t) => ({ token: t.token, symbol: t.symbol, timestamp: t.timestamp, hash: t.hash })),
      counterparties: [...new Set([...h.txs.map((t) => (t.from === a ? t.to : t.from)), ...h.tokenTransfers.map((t) => (t.from === a ? t.to : t.from))].filter((x): x is string => Boolean(x)))],
      isContract: false,
    };
  }
}

/** Prices for the synthetic demo market. */
export class DemoPriceSource implements PriceSource {
  readonly name = "demo-market";
  constructor(private readonly now?: () => number) {}
  private m() {
    return market(this.now?.() ?? Math.floor(Date.now() / 1000));
  }
  private at(asset: string, ts: number): number | null {
    const m = this.m();
    if (asset === "native" || asset === DEMO_WETH) return m.ethPrice(ts);
    if (asset === DEMO_USDC) return 1;
    const t = m.token(asset);
    return t ? m.price(t, ts) : null;
  }
  async historical(reqs: PriceRequest[]) {
    const out = new Map<string, PricePoint>();
    for (const r of reqs) {
      const ts = hourBucket(r.timestamp);
      const p = this.at(r.asset, ts);
      if (p !== null) out.set(priceKey(r.asset, ts), { usd: p, source: "demo-market", timestamp: ts });
    }
    return out;
  }
  async current(assets: string[]) {
    const now = this.now?.() ?? Math.floor(Date.now() / 1000);
    const out = new Map<string, PricePoint>();
    for (const a of assets) {
      const p = this.at(a, now);
      if (p !== null) out.set(a, { usd: p, source: "demo-market", timestamp: now });
    }
    return out;
  }
  async firstRecorded(assets: string[]) {
    const m = this.m();
    const out = new Map<string, number>();
    for (const a of assets) {
      const t = m.token(a);
      if (t) out.set(a, t.launch);
    }
    return out;
  }
}
