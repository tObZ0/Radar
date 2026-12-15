import { getAddress, zeroAddress, type Address, type Hash, type Log, type PublicClient } from "viem";
import type { ChainConfig, DexKind } from "@radar/chains";
import { erc20Abi, v2PairAbi, v3PoolAbi } from "./abis";
import { TOPICS, decodeLog, type DecodedEvent } from "./decode";
import { measured, unavailable, ProviderError, type Measured } from "./errors";
import { getLogsChunked } from "./logs";
import { getTokenMarket } from "./pricing";
import { withExplorer } from "./providers";
import { BURN_ADDRESSES, getTokenMetadata, type TokenMetadata } from "./token";
import { toFloat, v2Price, v3PriceToken0InToken1 } from "./units";

/**
 * Rug Replay: rebuilds a token's onchain life block by block from raw logs.
 *
 * Every number in a replay comes from logs inside the replayed window: ERC-20
 * Transfer events for balances and supply, Sync / Swap / Mint / Burn events for
 * pool state. Prices and liquidity are expressed in the pool's quote asset
 * (e.g. WETH or USDT), never in historical USD, because RADAR has no
 * historical USD price source. Pattern labels ("liquidity pulled", "insider
 * dump") are descriptions of what the events show, not findings of intent.
 */

export interface ReplayOptions {
  /** Start block. Defaults to the deployment block (or `head - window` when it can't be found). */
  fromBlock?: bigint;
  /** End block. Defaults to `from + window`, capped at the chain head. */
  toBlock?: bigint;
  /** Window length used when `toBlock` is not given. Default 24. */
  windowHours?: number;
  /** "deploy" replays forward from deployment; "latest" replays the window that ends at the head. */
  anchor?: "deploy" | "latest";
  /** Timeline resolution. Default 240. */
  maxFrames?: number;
  /** eth_getLogs budget; the window is shortened (and marked incomplete) to stay inside it. Default 320. */
  maxLogRequests?: number;
  /** Buys this many blocks after the first liquidity add or fewer count as snipes. Default 3. */
  sniperBlocks?: number;
  /** Parallel eth_getLogs requests. Default 4. */
  concurrency?: number;
  /** Skip explorer lookups (tests / chains without an explorer). */
  explorer?: boolean;
}

export interface ReplayPool {
  address: Address;
  dexId: string;
  dexName: string;
  kind: DexKind;
  fee?: number;
  quoteToken: Address;
  quoteSymbol: string;
  quoteDecimals: number;
  swaps: number;
}

export interface ReplayPoolFrame {
  /** Base token price in quote units after the last event in the frame. */
  price: number | null;
  /** Null while the pool's balances are unknown (window starts mid-life and chain state could not be read). */
  baseReserve: number | null;
  quoteReserve: number | null;
  /** Pool value in quote units (v2: 2 × quote reserve; v3: quote + base × price). */
  liquidityQuote: number | null;
}

export interface ReplayFrame {
  index: number;
  fromBlock: number;
  toBlock: number;
  /** Timestamp of `toBlock`, or null when the RPC didn't return it. */
  timestamp: number | null;
  pools: ReplayPoolFrame[];
  /** Null when the window doesn't start at deployment, so balances are unknown. */
  holders: number | null;
  top10Share: number | null;
  deployerShare: number | null;
  supply: number | null;
  buys: number;
  sells: number;
  liquidityEvents: number;
}

export type ReplayEventKind = "deploy" | "supply_mint" | "supply_burn" | "liquidity_add" | "liquidity_remove" | "buy" | "sell" | "insider_transfer" | "ownership";

export type ActorLabel = "deployer" | "owner" | "liquidity-provider" | "pre-launch-recipient" | "sniper" | "token-contract";

export interface ReplayEvent {
  id: string;
  kind: ReplayEventKind;
  block: number;
  logIndex: number;
  txHash: Hash;
  frame: number;
  actor: Address | null;
  counterparty?: Address | null;
  pool?: number;
  baseAmount?: number;
  quoteAmount?: number;
  priceBefore?: number | null;
  priceAfter?: number | null;
  /** Relative price change caused by the transaction (e.g. -0.42 = -42%). */
  priceImpact?: number | null;
  /** Liquidity removals: fraction of the pool's quote reserve removed. */
  shareOfPool?: number;
  /** Supply events / transfers: fraction of supply at the time. */
  shareOfSupply?: number;
  labels: ActorLabel[];
}

export type MomentSeverity = "info" | "warn" | "critical";

export interface ReplayMoment {
  id: string;
  kind:
    | "deployed"
    | "liquidity_added"
    | "first_buy"
    | "snipers"
    | "peak_price"
    | "peak_liquidity"
    | "ownership"
    | "supply_mint"
    | "liquidity_removed"
    | "big_sell"
    | "price_collapse"
    | "liquidity_collapse";
  title: string;
  description: string;
  severity: MomentSeverity;
  block: number;
  frame: number;
  timestamp: number | null;
  txHash?: Hash;
  actor?: Address | null;
  labels?: ActorLabel[];
}

export interface EarlyBuyer {
  address: Address;
  firstBuyBlock: number;
  blocksAfterLaunch: number | null;
  bought: number;
  sold: number;
  /** sold / bought, capped at 1. */
  soldShare: number;
  balanceAtEnd: number | null;
  sniper: boolean;
  labels: ActorLabel[];
}

export type ReplayPattern = "liquidity_pulled" | "supply_inflation" | "insider_dump" | "price_collapse" | "no_collapse" | "insufficient_data";

export interface ReplayVerdict {
  pattern: ReplayPattern;
  severity: MomentSeverity;
  title: string;
  summary: string;
  /** Moment ids that support the verdict. */
  evidence: string[];
  disclaimer: string;
}

export interface ReplayReport {
  chain: { id: number; slug: string; name: string; explorerUrl: string };
  token: TokenMetadata;
  deployment: Measured<{ block: number; txHash: Hash | null; deployer: Address | null; timestamp: number | null }>;
  window: {
    fromBlock: number;
    toBlock: number;
    headBlock: number;
    requestedToBlock: number;
    /** True when the window was cut short to stay inside the log-request budget. */
    clamped: boolean;
    startsAtDeployment: boolean;
    logRequests: number;
    blocksPerFrame: number;
  };
  pools: ReplayPool[];
  primaryPool: number | null;
  frames: ReplayFrame[];
  events: ReplayEvent[];
  eventsTruncated: boolean;
  moments: ReplayMoment[];
  earlyBuyers: EarlyBuyer[];
  verdict: ReplayVerdict;
  stats: { buys: number; sells: number; uniqueBuyers: number; uniqueSellers: number; transfers: number; launchBlock: number | null };
  insiders: { address: Address; labels: ActorLabel[] }[];
  sources: string[];
  limitations: string[];
  generatedAt: string;
}

/* ------------------------------------------------------------------------- */

const lc = (a: string) => a.toLowerCase();
const BURN = new Set(BURN_ADDRESSES.map(lc));
const MAX_EVENTS = 1500;
const MAX_TX_LOOKUPS = 80;
const MAX_LOGS = 80_000;

/** eth_getLogs over [from, to] in parallel chunks; each chunk still halves on "range too large". */
async function getLogsParallel(
  client: PublicClient,
  chain: ChainConfig,
  params: { address: Address | Address[]; topics?: (Hash | Hash[] | null)[]; fromBlock: bigint; toBlock: bigint },
  concurrency: number,
): Promise<Log[]> {
  const step = BigInt(chain.logBlockRange);
  const ranges: [bigint, bigint][] = [];
  for (let f = params.fromBlock; f <= params.toBlock; f += step) ranges.push([f, f + step - 1n > params.toBlock ? params.toBlock : f + step - 1n]);
  const out: Log[][] = new Array(ranges.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, ranges.length) }, async () => {
      while (next < ranges.length) {
        const i = next++;
        const [fromBlock, toBlock] = ranges[i]!;
        out[i] = await getLogsChunked(client, chain, { ...params, fromBlock, toBlock });
      }
    }),
  );
  return out.flat();
}

/**
 * Deployment block: from the explorer's creation tx when available, otherwise
 * by binary search over historical `eth_getCode` (needs an archive-capable RPC).
 */
async function findDeployment(
  chain: ChainConfig,
  client: PublicClient,
  token: Address,
  head: bigint,
  useExplorer: boolean,
): Promise<{ block: bigint; txHash: Hash | null; deployer: Address | null; source: string } | null> {
  if (useExplorer) {
    try {
      const { data, provider } = await withExplorer(chain, (p) => p.contractInfo(token));
      if (data.creationTx) {
        const r = await client.getTransactionReceipt({ hash: data.creationTx });
        return { block: r.blockNumber, txHash: data.creationTx, deployer: data.creator ?? getAddress(r.from), source: `${provider} creation tx` };
      }
    } catch {
      /* fall through to bytecode search */
    }
  }
  try {
    const has = async (b: bigint) => {
      const code = await client.getCode({ address: token, blockNumber: b });
      return !!code && code !== "0x";
    };
    if (!(await has(head))) return null;
    let lo = 0n;
    let hi = head;
    while (lo < hi) {
      const mid = (lo + hi) / 2n;
      if (await has(mid)) hi = mid;
      else lo = mid + 1n;
    }
    return { block: lo, txHash: null, deployer: null, source: "eth_getCode binary search" };
  } catch {
    return null;
  }
}

interface PoolState {
  kind: DexKind;
  baseIs0: boolean;
  baseDec: number;
  quoteDec: number;
  reserveBase: bigint;
  reserveQuote: bigint;
  sqrtP: bigint | null;
  /** Whether the reserves are absolute values rather than deltas from an unknown start. */
  known: boolean;
}

function poolPrice(p: PoolState): number | null {
  if (p.kind === "uniswap-v2") return v2Price(p.reserveBase, p.baseDec, p.reserveQuote, p.quoteDec);
  if (p.sqrtP == null) return null;
  const d0 = p.baseIs0 ? p.baseDec : p.quoteDec;
  const d1 = p.baseIs0 ? p.quoteDec : p.baseDec;
  const p01 = v3PriceToken0InToken1(p.sqrtP, d0, d1);
  if (p01 == null) return null;
  return p.baseIs0 ? p01 : p01 === 0 ? null : 1 / p01;
}

function poolView(p: PoolState): ReplayPoolFrame {
  const price = poolPrice(p);
  if (!p.known) return { price, baseReserve: null, quoteReserve: null, liquidityQuote: null };
  const base = toFloat(p.reserveBase < 0n ? 0n : p.reserveBase, p.baseDec);
  const quote = toFloat(p.reserveQuote < 0n ? 0n : p.reserveQuote, p.quoteDec);
  const liquidityQuote = p.kind === "uniswap-v2" ? quote * 2 : quote + (price ?? 0) * base;
  return { price, baseReserve: base, quoteReserve: quote, liquidityQuote };
}

const fmtPct = (x: number) => {
  const a = Math.abs(x);
  if (a > 0.999 && a < 1) return `${x < 0 ? "-" : ""}>99.9%`;
  return `${(x * 100).toFixed(a < 0.1 || (a > 0.99 && a < 1) ? 1 : 0)}%`;
};
const LABEL_TEXT: Record<ActorLabel, string> = {
  deployer: "the deployer",
  owner: "the contract owner",
  "liquidity-provider": "the liquidity provider",
  "pre-launch-recipient": "a wallet funded by the deployer before launch",
  sniper: "a launch sniper",
  "token-contract": "the token contract",
};
const LABEL_RANK: ActorLabel[] = ["deployer", "owner", "liquidity-provider", "pre-launch-recipient", "sniper", "token-contract"];
/** " (the deployer)" for the most telling label, or "". */
const roleOf = (ls: ActorLabel[]) => {
  const top = LABEL_RANK.find((l) => ls.includes(l));
  return top ? ` (${LABEL_TEXT[top]})` : "";
};
const INSIDER_LABELS: ActorLabel[] = ["deployer", "owner", "liquidity-provider", "pre-launch-recipient"];
/** Same-block ordering: causes before the collapses they trigger. */
const MOMENT_ORDER: ReplayMoment["kind"][] = ["deployed", "ownership", "liquidity_added", "first_buy", "snipers", "peak_liquidity", "peak_price", "supply_mint", "liquidity_removed", "big_sell", "liquidity_collapse", "price_collapse"];
const fmtAmt = (x: number) =>
  x >= 1e6 ? `${(x / 1e6).toFixed(2)}M` : x >= 1e3 ? `${(x / 1e3).toFixed(2)}K` : x >= 1 ? x.toFixed(2) : x.toPrecision(3);

/* ------------------------------------------------------------------------- */

export async function replayToken(chain: ChainConfig, client: PublicClient, address: Address, opts: ReplayOptions = {}): Promise<ReplayReport> {
  const token = await getTokenMetadata(chain, client, address);
  const tokenLc = lc(token.address);
  const head = await client.getBlockNumber({ cacheTime: 0 });
  const sources: string[] = [`${chain.name} JSON-RPC (eth_getLogs, eth_getBlockByNumber)`];
  const limitations: string[] = [];

  // --- window ---------------------------------------------------------------
  const windowHours = opts.windowHours ?? 24;
  const windowBlocks = BigInt(Math.max(1, Math.ceil((windowHours * 3_600_000) / chain.avgBlockTimeMs)));
  const anchor = opts.anchor ?? "deploy";
  const needDeployment = opts.fromBlock == null || anchor === "deploy";
  const dep = needDeployment ? await findDeployment(chain, client, token.address, head, opts.explorer !== false) : null;
  if (dep) sources.push(`Deployment block: ${dep.source}`);

  let from: bigint;
  if (opts.fromBlock != null) from = opts.fromBlock;
  else if (anchor === "deploy" && dep) from = dep.block;
  else from = head > windowBlocks ? head - windowBlocks : 0n;
  if (dep && from < dep.block) from = dep.block;
  if (from > head) throw new ProviderError("UNSUPPORTED", `Start block ${from} is after the chain head (${head})`);
  let to = opts.toBlock ?? from + windowBlocks;
  if (to > head) to = head;
  if (to < from) throw new ProviderError("UNSUPPORTED", "End block is before start block");
  const requestedTo = to;
  if (!dep && needDeployment) {
    limitations.push("Deployment block could not be found (no explorer creation tx and the RPC has no historical state). The replay starts mid-life, so holder balances are unknown.");
  }

  // --- pools ----------------------------------------------------------------
  const market = chain.features.dex ? await getTokenMarket(chain, client, token.address, token.decimals).catch(() => null) : null;
  if (!chain.features.dex) limitations.push(`DEX pools are not configured for ${chain.name}; the replay covers transfers only.`);
  const quoteDecimals = (q: Address) =>
    chain.wrappedNative && lc(q) === lc(chain.wrappedNative) ? chain.nativeCurrency.decimals : (chain.stablecoins.find((s) => lc(s.address) === lc(q))?.decimals ?? 18);
  const pools: ReplayPool[] = (market?.pools ?? []).map((p) => ({
    address: p.address,
    dexId: p.dexId,
    dexName: p.dexName,
    kind: p.kind,
    fee: p.fee,
    quoteToken: p.quoteToken,
    quoteSymbol: p.quoteSymbol,
    quoteDecimals: quoteDecimals(p.quoteToken),
    swaps: 0,
  }));
  const poolIndex = new Map(pools.map((p, i) => [lc(p.address), i]));
  const v3Pools = pools.filter((p) => p.kind === "uniswap-v3");
  if (pools.length) sources.push(`Pools discovered on ${[...new Set(pools.map((p) => p.dexName))].join(", ")} against wrapped native and registered stablecoins`);
  if (v3Pools.length) limitations.push("Concentrated-liquidity (v3) pool balances are rebuilt from token transfers; uncollected fees are not included.");

  // --- log budget -------------------------------------------------------------
  const streams = 1 + (pools.length ? 1 : 0) + (v3Pools.length ? 2 : 0);
  const budget = opts.maxLogRequests ?? 320;
  const range = BigInt(chain.logBlockRange);
  const maxSpan = BigInt(Math.max(1, Math.floor(budget / streams))) * range;
  let clamped = false;
  if (to - from + 1n > maxSpan) {
    to = from + maxSpan - 1n;
    clamped = true;
    limitations.push(`The window was shortened to ${maxSpan.toLocaleString()} blocks to stay within the RPC request budget. Use a shorter window or a later start block to see the rest.`);
  }

  // --- fetch logs -------------------------------------------------------------
  const concurrency = opts.concurrency ?? 4;
  const poolTopics = [TOPICS.v2Swap, TOPICS.v2Mint, TOPICS.v2Burn, TOPICS.v2Sync, TOPICS.v3Swap, TOPICS.v3Mint, TOPICS.v3Burn];
  const v3Topic = v3Pools.map((p) => `0x000000000000000000000000${p.address.slice(2).toLowerCase()}` as Hash);
  const v3Quotes = [...new Set(v3Pools.map((p) => p.quoteToken))];
  const [tokenLogs, poolLogs, quoteIn, quoteOut] = await Promise.all([
    getLogsParallel(client, chain, { address: token.address, topics: [[TOPICS.transfer, TOPICS.ownershipTransferred]], fromBlock: from, toBlock: to }, concurrency),
    pools.length ? getLogsParallel(client, chain, { address: pools.map((p) => p.address), topics: [poolTopics], fromBlock: from, toBlock: to }, concurrency) : [],
    v3Pools.length ? getLogsParallel(client, chain, { address: v3Quotes, topics: [TOPICS.transfer, null, v3Topic], fromBlock: from, toBlock: to }, concurrency) : [],
    v3Pools.length ? getLogsParallel(client, chain, { address: v3Quotes, topics: [TOPICS.transfer, v3Topic], fromBlock: from, toBlock: to }, concurrency) : [],
  ]);
  const logRequests = Number((to - from) / range + 1n) * streams;

  interface Item {
    ev: DecodedEvent;
    block: bigint;
    logIndex: number;
    tx: Hash;
  }
  const seen = new Set<string>();
  let items: Item[] = [];
  for (const l of [...tokenLogs, ...poolLogs, ...quoteIn, ...quoteOut]) {
    if (l.blockNumber == null || l.transactionHash == null || l.logIndex == null) continue;
    const key = `${l.transactionHash}:${l.logIndex}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const ev = decodeLog(l);
    if (ev) items.push({ ev, block: l.blockNumber, logIndex: l.logIndex, tx: l.transactionHash });
  }
  items.sort((a, b) => (a.block === b.block ? a.logIndex - b.logIndex : a.block < b.block ? -1 : 1));
  if (items.length > MAX_LOGS) {
    const cut = items[MAX_LOGS]!.block;
    items = items.filter((i) => i.block < cut);
    to = cut - 1n;
    clamped = true;
    limitations.push(`This token has more than ${MAX_LOGS.toLocaleString()} events in the window; the replay stops at block ${to}.`);
  }

  // --- pre-pass: deployer, launch block, tx senders ---------------------------
  const startsAtDeployment = !!dep && from === dep.block;
  const firstMint = items.find((i) => i.ev.type === "transfer" && lc(i.ev.token) === tokenLc && lc(i.ev.from) === lc(zeroAddress));
  let deployer: Address | null = dep?.deployer ?? null;
  let deployTx: Hash | null = dep?.txHash ?? null;
  const liqTxs = [...new Set(items.filter((i) => ["v2_mint", "v2_burn", "v3_mint", "v3_burn"].includes(i.ev.type)).map((i) => i.tx))];
  const lookups = [...new Set([...(deployer || !startsAtDeployment || !firstMint ? [] : [firstMint.tx]), ...(deployTx && !deployer ? [deployTx] : []), ...liqTxs])].slice(0, MAX_TX_LOOKUPS);
  const senders = new Map<string, Address>();
  await Promise.all(
    lookups.map(async (h) => {
      try {
        const t = await client.getTransaction({ hash: h });
        senders.set(h, getAddress(t.from));
      } catch {
        /* sender stays unknown */
      }
    }),
  );
  if (liqTxs.length > MAX_TX_LOOKUPS) limitations.push(`Only the first ${MAX_TX_LOOKUPS} liquidity transactions were attributed to a sender.`);
  if (!deployer && startsAtDeployment && firstMint) {
    deployer = senders.get(firstMint.tx) ?? null;
    deployTx = deployTx ?? firstMint.tx;
  }
  if (!deployer && deployTx) deployer = senders.get(deployTx) ?? null;
  // Launch analysis (snipers, seeders, pre-launch recipients) only makes sense when the window starts at deployment.
  const launchItem = startsAtDeployment ? items.find((i) => i.ev.type === "v2_mint" || i.ev.type === "v3_mint") : undefined;
  const launchBlock = launchItem?.block ?? null;

  const labels = new Map<string, Set<ActorLabel>>();
  const label = (a: string | null | undefined, l: ActorLabel) => {
    if (!a) return;
    const k = lc(a);
    if (!labels.has(k)) labels.set(k, new Set());
    labels.get(k)!.add(l);
  };
  label(deployer, "deployer");
  label(token.address, "token-contract");
  if (startsAtDeployment) {
    // The wallet that seeded each pool is an insider; later LPs are ordinary market participants.
    const seeded = new Set<string>();
    for (const it of items) {
      if (it.ev.type !== "v2_mint" && it.ev.type !== "v3_mint") continue;
      const pk = lc(it.ev.pool);
      if (seeded.has(pk)) continue;
      seeded.add(pk);
      label(senders.get(it.tx), "liquidity-provider");
    }
  }
  const labelsOf = (a: string | null | undefined): ActorLabel[] => (a ? [...(labels.get(lc(a)) ?? [])] : []);
  const isInsider = (a: string | null | undefined) => labelsOf(a).some((l) => INSIDER_LABELS.includes(l));

  // --- frames -----------------------------------------------------------------
  const span = Number(to - from + 1n);
  const frameCount = Math.max(1, Math.min(opts.maxFrames ?? 240, span));
  const perFrame = Math.ceil(span / frameCount);
  const frameOf = (b: bigint | number) => Math.min(frameCount - 1, Math.max(0, Math.floor((Number(b) - Number(from)) / perFrame)));
  const frameEnd = (i: number) => Math.min(Number(to), Number(from) + (i + 1) * perFrame - 1);

  // --- state ----------------------------------------------------------------
  const poolStates: PoolState[] = pools.map((p) => {
    const baseIs0 = lc(token.address) < lc(p.quoteToken);
    // From deployment every pool starts empty, so zero is exact.
    return { kind: p.kind, baseIs0, baseDec: token.decimals, quoteDec: p.quoteDecimals, reserveBase: 0n, reserveQuote: 0n, sqrtP: null, known: startsAtDeployment };
  });
  if (!startsAtDeployment && pools.length) {
    // Mid-life window: seed each pool from chain state so values are absolute, not deltas.
    //   v2: reserves at the block before the window.
    //   v3: balances at the window end minus the window's net transfers (works on non-archive RPCs when the window ends at the head),
    //       and slot0 before the window for the opening price.
    const before = from > 0n ? from - 1n : 0n;
    const at = (b: bigint) => (b >= head ? undefined : b);
    await Promise.all(
      pools.map(async (p, pi) => {
        const st = poolStates[pi]!;
        try {
          if (p.kind === "uniswap-v2") {
            const [r0, r1] = await client.readContract({ address: p.address, abi: v2PairAbi, functionName: "getReserves", blockNumber: at(before) });
            st.reserveBase = st.baseIs0 ? r0 : r1;
            st.reserveQuote = st.baseIs0 ? r1 : r0;
            st.known = true;
            return;
          }
          const pl = lc(p.address);
          let dBase = 0n;
          let dQuote = 0n;
          for (const it of items) {
            if (it.ev.type !== "transfer") continue;
            const tl = lc(it.ev.token);
            const sign = lc(it.ev.to) === pl ? 1n : lc(it.ev.from) === pl ? -1n : 0n;
            if (!sign) continue;
            if (tl === tokenLc) dBase += sign * it.ev.value;
            else if (tl === lc(p.quoteToken)) dQuote += sign * it.ev.value;
          }
          const [b, q] = await Promise.all([
            client.readContract({ address: token.address, abi: erc20Abi, functionName: "balanceOf", args: [p.address], blockNumber: at(to) }),
            client.readContract({ address: p.quoteToken, abi: erc20Abi, functionName: "balanceOf", args: [p.address], blockNumber: at(to) }),
          ]);
          st.reserveBase = b - dBase;
          st.reserveQuote = q - dQuote;
          st.known = true;
          try {
            const s0 = await client.readContract({ address: p.address, abi: v3PoolAbi, functionName: "slot0", blockNumber: at(before) });
            st.sqrtP = s0[0];
          } catch {
            /* opening price unknown until the first swap */
          }
        } catch {
          /* stays unknown until a Sync (v2); v3 stays unknown */
        }
      }),
    );
    if (poolStates.some((st) => !st.known)) limitations.push("Some pool balances could not be read from chain state at the window's edges (the RPC may not serve historical state); those values show as unavailable.");
  }
  const balances = new Map<string, bigint>();
  let holderCount = 0;
  let supply = 0n;
  const excluded = (a: string) => BURN.has(a) || poolIndex.has(a) || a === tokenLc;
  const credit = (a: string, v: bigint) => {
    const before = balances.get(a) ?? 0n;
    const after = before + v;
    balances.set(a, after);
    if (!excluded(a)) {
      if (before <= 0n && after > 0n) holderCount++;
      else if (before > 0n && after <= 0n) holderCount--;
    }
  };

  const frames: ReplayFrame[] = [];
  let cur = { buys: 0, sells: 0, liquidityEvents: 0 };
  const snapshot = (index: number): ReplayFrame => {
    let top10Share: number | null = null;
    let deployerShare: number | null = null;
    if (startsAtDeployment && supply > 0n) {
      const top = [...balances.entries()]
        .filter(([a, v]) => v > 0n && !excluded(a))
        .map(([, v]) => v)
        .sort((x, y) => (x > y ? -1 : x < y ? 1 : 0))
        .slice(0, 10)
        .reduce((s, v) => s + v, 0n);
      top10Share = Number((top * 1_000_000n) / supply) / 1_000_000;
      if (deployer) deployerShare = Number(((balances.get(lc(deployer)) ?? 0n) * 1_000_000n) / supply) / 1_000_000;
    }
    return {
      index,
      fromBlock: Number(from) + index * perFrame,
      toBlock: frameEnd(index),
      timestamp: null,
      pools: poolStates.map(poolView),
      holders: startsAtDeployment ? holderCount : null,
      top10Share,
      deployerShare,
      supply: startsAtDeployment ? toFloat(supply, token.decimals) : null,
      ...cur,
    };
  };
  const flushUntil = (block: bigint) => {
    while (frames.length < frameCount && frameEnd(frames.length) < Number(block)) {
      frames.push(snapshot(frames.length));
      cur = { buys: 0, sells: 0, liquidityEvents: 0 };
    }
  };

  const events: ReplayEvent[] = [];
  let eventsTruncated = false;
  const pushEvent = (e: Omit<ReplayEvent, "id" | "frame">, keep: boolean) => {
    if (!keep) return;
    if (events.length >= MAX_EVENTS) {
      eventsTruncated = true;
      return;
    }
    events.push({ ...e, id: `${e.txHash}:${e.logIndex}`, frame: frameOf(e.block) });
  };

  const buyers = new Map<string, { first: bigint; bought: bigint; sold: bigint }>();
  const sellers = new Set<string>();
  let totalBuys = 0;
  let totalSells = 0;
  let transfers = 0;

  // --- main pass: one transaction at a time ------------------------------------
  let i = 0;
  while (i < items.length) {
    const tx = items[i]!.tx;
    const block = items[i]!.block;
    let j = i;
    while (j < items.length && items[j]!.tx === tx) j++;
    const group = items.slice(i, j);
    i = j;
    flushUntil(block);

    const priceBefore = poolStates.map(poolPrice);
    const quoteBefore = poolStates.map((p) => p.reserveQuote);
    const supplyBefore = supply;

    // apply state changes
    const tokenMoves: { from: string; to: string; value: bigint; logIndex: number }[] = [];
    for (const it of group) {
      const ev = it.ev;
      if (ev.type === "transfer") {
        const f = lc(ev.from);
        const t = lc(ev.to);
        if (lc(ev.token) === tokenLc) {
          transfers++;
          tokenMoves.push({ from: f, to: t, value: ev.value, logIndex: it.logIndex });
          if (f === lc(zeroAddress)) supply += ev.value;
          else credit(f, -ev.value);
          if (t === lc(zeroAddress)) supply -= ev.value;
          else credit(t, ev.value);
          const fp = poolIndex.get(f);
          const tp = poolIndex.get(t);
          if (fp != null && pools[fp]!.kind === "uniswap-v3") poolStates[fp]!.reserveBase -= ev.value;
          if (tp != null && pools[tp]!.kind === "uniswap-v3") poolStates[tp]!.reserveBase += ev.value;
        } else {
          // quote-token transfer into / out of a v3 pool
          const fp = poolIndex.get(f);
          const tp = poolIndex.get(t);
          if (fp != null && pools[fp]!.kind === "uniswap-v3" && lc(pools[fp]!.quoteToken) === lc(ev.token)) poolStates[fp]!.reserveQuote -= ev.value;
          if (tp != null && pools[tp]!.kind === "uniswap-v3" && lc(pools[tp]!.quoteToken) === lc(ev.token)) poolStates[tp]!.reserveQuote += ev.value;
        }
      } else if (ev.type === "v2_sync") {
        const pi = poolIndex.get(lc(ev.pool));
        if (pi == null) continue;
        const s = poolStates[pi]!;
        s.reserveBase = s.baseIs0 ? ev.reserve0 : ev.reserve1;
        s.reserveQuote = s.baseIs0 ? ev.reserve1 : ev.reserve0;
        s.known = true;
      } else if (ev.type === "v3_swap") {
        const pi = poolIndex.get(lc(ev.pool));
        if (pi != null) poolStates[pi]!.sqrtP = ev.sqrtPriceX96;
      } else if (ev.type === "ownership_transferred" && lc(ev.contract) === tokenLc) {
        if (ev.newOwner !== zeroAddress) label(ev.newOwner, "owner");
      }
    }
    const priceAfter = poolStates.map(poolPrice);
    const impact = (pi: number) => {
      const b = priceBefore[pi];
      const a = priceAfter[pi];
      return b != null && a != null && b > 0 ? a / b - 1 : null;
    };
    const sender = senders.get(tx) ?? null;

    // pre-launch distribution from the deployer marks recipients as insiders
    if (deployer && (launchBlock == null || block <= launchBlock)) {
      for (const m of tokenMoves) if (m.from === lc(deployer) && !excluded(m.to) && m.to !== lc(zeroAddress)) label(getAddress(m.to), "pre-launch-recipient");
    }

    // emit events
    for (const it of group) {
      const ev = it.ev;
      const base = { block: Number(it.block), logIndex: it.logIndex, txHash: it.tx };
      if (ev.type === "transfer" && lc(ev.token) === tokenLc) {
        const f = lc(ev.from);
        const t = lc(ev.to);
        const share = supplyBefore > 0n ? Number((ev.value * 1_000_000n) / (supplyBefore > supply ? supplyBefore : supply)) / 1_000_000 : 1;
        if (f === lc(zeroAddress)) {
          const isDeploy = startsAtDeployment && firstMint != null && it.tx === firstMint.tx && it.logIndex === firstMint.logIndex;
          pushEvent({ ...base, kind: isDeploy ? "deploy" : "supply_mint", actor: isDeploy ? deployer : (sender ?? null), counterparty: getAddress(ev.to), baseAmount: toFloat(ev.value, token.decimals), shareOfSupply: isDeploy ? 1 : share, labels: labelsOf(ev.to) }, true);
        } else if (t === lc(zeroAddress) || BURN.has(t)) {
          pushEvent({ ...base, kind: "supply_burn", actor: getAddress(ev.from), baseAmount: toFloat(ev.value, token.decimals), shareOfSupply: share, labels: labelsOf(ev.from) }, share >= 0.01);
        } else if (!poolIndex.has(f) && !poolIndex.has(t) && isInsider(f) && share >= 0.01) {
          pushEvent({ ...base, kind: "insider_transfer", actor: getAddress(ev.from), counterparty: getAddress(ev.to), baseAmount: toFloat(ev.value, token.decimals), shareOfSupply: share, labels: labelsOf(ev.from) }, true);
        }
        continue;
      }
      if (ev.type === "ownership_transferred" && lc(ev.contract) === tokenLc) {
        pushEvent({ ...base, kind: "ownership", actor: ev.previousOwner === zeroAddress ? null : ev.previousOwner, counterparty: ev.newOwner, labels: labelsOf(ev.previousOwner) }, true);
        continue;
      }
      if (!("pool" in ev)) continue;
      const pi = poolIndex.get(lc(ev.pool));
      if (pi == null) continue;
      const st = poolStates[pi]!;
      const p = pools[pi]!;
      if (ev.type === "v2_mint" || ev.type === "v3_mint" || ev.type === "v2_burn" || ev.type === "v3_burn") {
        const a0 = ev.amount0;
        const a1 = ev.amount1;
        const baseAmt = toFloat(st.baseIs0 ? a0 : a1, token.decimals);
        const quoteRaw = st.baseIs0 ? a1 : a0;
        const quoteAmt = toFloat(quoteRaw, p.quoteDecimals);
        const add = ev.type === "v2_mint" || ev.type === "v3_mint";
        cur.liquidityEvents++;
        const before = quoteBefore[pi]!; // quote reserve before this transaction
        const shareOfPool = add || !st.known ? undefined : before > 0n ? Math.min(1, Number((quoteRaw * 1_000_000n) / before) / 1_000_000) : 1;
        pushEvent(
          { ...base, kind: add ? "liquidity_add" : "liquidity_remove", actor: sender, pool: pi, baseAmount: baseAmt, quoteAmount: quoteAmt, priceBefore: priceBefore[pi], priceAfter: priceAfter[pi], priceImpact: impact(pi), shareOfPool, labels: labelsOf(sender) },
          true,
        );
        continue;
      }
      if (ev.type === "v2_swap" || ev.type === "v3_swap") {
        p.swaps++;
        let baseIn: bigint;
        let baseOut: bigint;
        let quoteAbs: bigint;
        if (ev.type === "v2_swap") {
          baseIn = st.baseIs0 ? ev.amount0In : ev.amount1In;
          baseOut = st.baseIs0 ? ev.amount0Out : ev.amount1Out;
          const qIn = st.baseIs0 ? ev.amount1In : ev.amount0In;
          const qOut = st.baseIs0 ? ev.amount1Out : ev.amount0Out;
          quoteAbs = qIn > qOut ? qIn - qOut : qOut - qIn;
        } else {
          const bd = st.baseIs0 ? ev.amount0 : ev.amount1;
          const qd = st.baseIs0 ? ev.amount1 : ev.amount0;
          baseIn = bd > 0n ? bd : 0n;
          baseOut = bd < 0n ? -bd : 0n;
          quoteAbs = qd < 0n ? -qd : qd;
        }
        const buy = baseOut > baseIn;
        const pl = lc(p.address);
        // actor: the wallet receiving base from (buy) or sending base to (sell) this pool in the same tx
        const legs = tokenMoves.filter((m) => (buy ? m.from === pl && m.to !== pl : m.to === pl && m.from !== pl));
        const leg = legs.sort((x, y) => (x.value > y.value ? -1 : 1))[0];
        const fallback = ev.type === "v2_swap" ? (buy ? ev.to : ev.sender) : buy ? ev.recipient : ev.sender;
        const actor = getAddress(leg ? (buy ? leg.to : leg.from) : fallback);
        const amt = buy ? baseOut - baseIn : baseIn - baseOut;
        const al = lc(actor);
        if (buy) {
          totalBuys++;
          cur.buys++;
          const b = buyers.get(al) ?? { first: it.block, bought: 0n, sold: 0n };
          b.bought += amt;
          buyers.set(al, b);
          if (launchBlock != null && it.block - launchBlock <= BigInt(opts.sniperBlocks ?? 3) && !isInsider(al)) label(actor, "sniper");
        } else {
          totalSells++;
          cur.sells++;
          sellers.add(al);
          const b = buyers.get(al);
          if (b) b.sold += amt;
        }
        const imp = impact(pi);
        const notable = (imp != null && Math.abs(imp) >= 0.02) || isInsider(al) || labelsOf(al).includes("sniper") || totalBuys + totalSells <= 25;
        pushEvent(
          { ...base, kind: buy ? "buy" : "sell", actor, pool: pi, baseAmount: toFloat(amt, token.decimals), quoteAmount: toFloat(quoteAbs, p.quoteDecimals), priceBefore: priceBefore[pi], priceAfter: priceAfter[pi], priceImpact: imp, labels: labelsOf(al) },
          notable,
        );
      }
    }
  }
  flushUntil(to + 1n);
  while (frames.length < frameCount) frames.push(snapshot(frames.length));

  // Labels can be learned after an event was recorded (e.g. a later ownership transfer); refresh them.
  for (const e of events) if (e.actor) e.labels = labelsOf(e.actor);

  // --- timestamps -------------------------------------------------------------
  const tsBlocks = new Set<number>(frames.map((f) => f.toBlock));
  if (dep) tsBlocks.add(Number(dep.block));
  const ts = new Map<number, number>();
  await Promise.all(
    [...tsBlocks].map(async (b) => {
      try {
        const blk = await client.getBlock({ blockNumber: BigInt(b) });
        ts.set(b, Number(blk.timestamp));
      } catch {
        /* leave null */
      }
    }),
  );
  for (const f of frames) f.timestamp = ts.get(f.toBlock) ?? null;
  if (frames.some((f) => f.timestamp == null)) limitations.push("Some block timestamps could not be read; those frames show block numbers only.");
  const frameTs = (frame: number) => frames[frame]?.timestamp ?? null;

  // --- primary pool -------------------------------------------------------------
  let primaryPool: number | null = null;
  for (let idx = 0; idx < pools.length; idx++) if (primaryPool == null || pools[idx]!.swaps > pools[primaryPool]!.swaps) primaryPool = idx;
  if (primaryPool != null && pools[primaryPool]!.swaps === 0 && !events.some((e) => e.kind === "liquidity_add")) primaryPool = null;

  // --- moments ----------------------------------------------------------------
  const moments: ReplayMoment[] = [];
  const moment = (m: Omit<ReplayMoment, "frame" | "timestamp">) => {
    const frame = frameOf(m.block);
    moments.push({ ...m, frame, timestamp: frameTs(frame) });
  };
  const who = (a: Address | null | undefined) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "an unknown wallet");
  const sym = token.symbol ?? "tokens";

  const deployEv = events.find((e) => e.kind === "deploy");
  if (deployEv)
    moment({ id: "deployed", kind: "deployed", severity: "info", block: deployEv.block, txHash: deployEv.txHash, actor: deployer, labels: ["deployer"], title: "Token deployed", description: `${who(deployer)} deployed ${token.name ?? "the token"} and received the initial supply of ${fmtAmt(deployEv.baseAmount ?? 0)} ${sym}.` });

  const firstAdds = new Map<number, ReplayEvent>();
  if (startsAtDeployment) for (const e of events) if (e.kind === "liquidity_add" && e.pool != null && !firstAdds.has(e.pool)) firstAdds.set(e.pool, e);
  for (const [pi, e] of firstAdds) {
    const p = pools[pi]!;
    moment({ id: `liquidity_added:${pi}`, kind: "liquidity_added", severity: "info", block: e.block, txHash: e.txHash, actor: e.actor, labels: e.labels, title: `Liquidity added on ${p.dexName}`, description: `${who(e.actor)}${roleOf(e.labels)} seeded the ${sym}/${p.quoteSymbol} pool with ${fmtAmt(e.quoteAmount ?? 0)} ${p.quoteSymbol} and ${fmtAmt(e.baseAmount ?? 0)} ${sym}.` });
  }

  const firstBuy = startsAtDeployment ? events.find((e) => e.kind === "buy") : undefined;
  if (firstBuy) {
    const after = launchBlock != null ? firstBuy.block - Number(launchBlock) : null;
    moment({ id: "first_buy", kind: "first_buy", severity: "info", block: firstBuy.block, txHash: firstBuy.txHash, actor: firstBuy.actor, title: "First buy", description: `${who(firstBuy.actor)} bought ${fmtAmt(firstBuy.baseAmount ?? 0)} ${sym}${after != null ? ` ${after} block${after === 1 ? "" : "s"} after liquidity was added` : ""}.` });
  }
  const snipers = [...labels.entries()].filter(([, s]) => s.has("sniper")).map(([a]) => a);
  if (snipers.length && launchBlock != null) {
    const sniped = snipers.reduce((s, a) => s + (buyers.get(a)?.bought ?? 0n), 0n);
    const supplyAtLaunch = frames[frameOf(launchBlock)]?.supply ?? null;
    const share = supplyAtLaunch ? toFloat(sniped, token.decimals) / supplyAtLaunch : null;
    moment({
      id: "snipers",
      kind: "snipers",
      severity: snipers.length >= 3 || (share ?? 0) >= 0.1 ? "warn" : "info",
      block: Number(launchBlock) + (opts.sniperBlocks ?? 3),
      title: `${snipers.length} wallet${snipers.length === 1 ? "" : "s"} sniped the launch`,
      description: `${snipers.length} non-insider wallet${snipers.length === 1 ? "" : "s"} bought within ${opts.sniperBlocks ?? 3} blocks of the first liquidity add, taking ${fmtAmt(toFloat(sniped, token.decimals))} ${sym}${share != null ? ` (${fmtPct(share)} of supply)` : ""}.`,
    });
  }

  for (const e of events.filter((x) => x.kind === "ownership")) {
    const renounced = e.counterparty === zeroAddress;
    if (e.actor == null) continue; // constructor assignment
    moment({ id: `ownership:${e.id}`, kind: "ownership", severity: "info", block: e.block, txHash: e.txHash, actor: e.actor, title: renounced ? "Ownership renounced" : "Ownership transferred", description: renounced ? `${who(e.actor)} renounced ownership of the token contract.` : `Ownership moved from ${who(e.actor)} to ${who(e.counterparty)}.` });
  }

  for (const e of events.filter((x) => x.kind === "supply_mint" && launchBlock != null && x.block > Number(launchBlock))) {
    const share = e.shareOfSupply ?? 0;
    moment({ id: `supply_mint:${e.id}`, kind: "supply_mint", severity: share >= 0.05 ? "critical" : "warn", block: e.block, txHash: e.txHash, actor: e.actor, labels: e.actor ? labelsOf(e.actor) : [], title: "New supply minted after launch", description: `${fmtAmt(e.baseAmount ?? 0)} ${sym} (${fmtPct(share)} of supply) were minted to ${who(e.counterparty)} after trading had started.` });
  }

  for (const e of events.filter((x) => x.kind === "liquidity_remove")) {
    const share = e.shareOfPool ?? 0;
    if (share < 0.1) continue;
    const p = pools[e.pool!]!;
    moment({ id: `liquidity_removed:${e.id}`, kind: "liquidity_removed", severity: share >= 0.5 ? "critical" : "warn", block: e.block, txHash: e.txHash, actor: e.actor, labels: e.labels, title: share >= 0.5 ? "Liquidity pulled" : "Liquidity partly removed", description: `${who(e.actor)}${roleOf(e.labels)} removed ${fmtPct(share)} of the ${sym}/${p.quoteSymbol} pool: ${fmtAmt(e.quoteAmount ?? 0)} ${p.quoteSymbol} and ${fmtAmt(e.baseAmount ?? 0)} ${sym}.` });
  }

  // Sells that crashed the price (≤ -30%), plus insider sells of ≥ 1% of supply whatever their impact.
  const supplyAt = (e: ReplayEvent) => frames[e.frame]?.supply ?? null;
  const bigSells = events
    .filter((e) => {
      if (e.kind !== "sell") return false;
      if (e.priceImpact != null && e.priceImpact <= -0.3) return true;
      const s = supplyAt(e);
      return e.labels.some((l) => INSIDER_LABELS.includes(l)) && s != null && s > 0 && (e.baseAmount ?? 0) / s >= 0.01;
    })
    .sort((a, b) => (a.priceImpact ?? 0) - (b.priceImpact ?? 0))
    .slice(0, 6);
  for (const e of bigSells) {
    const insider = e.labels.some((l) => INSIDER_LABELS.includes(l));
    const crash = e.priceImpact != null && e.priceImpact <= -0.3;
    moment({
      id: `big_sell:${e.id}`,
      kind: "big_sell",
      severity: insider && crash ? "critical" : "warn",
      block: e.block,
      txHash: e.txHash,
      actor: e.actor,
      labels: e.labels,
      title: insider ? (crash ? "Insider dump" : "Insider sold") : "Large sell",
      description: `${who(e.actor)}${roleOf(e.labels)} sold ${fmtAmt(e.baseAmount ?? 0)} ${sym} for ${fmtAmt(e.quoteAmount ?? 0)} ${pools[e.pool!]!.quoteSymbol}${e.priceImpact != null ? `, moving the price ${fmtPct(e.priceImpact)}` : ""}.`,
    });
  }

  // peaks and collapses on the primary pool
  const collapse: { price?: ReplayMoment; liquidity?: ReplayMoment } = {};
  let peakPriceFrame: number | null = null;
  let peakLiqFrame: number | null = null;
  if (primaryPool != null) {
    const pi = primaryPool;
    const q = pools[pi]!.quoteSymbol;
    let peakP = 0;
    let peakL = 0;
    for (let idx = 0; idx < frames.length; idx++) {
      const pf = frames[idx]!.pools[pi]!;
      if (pf.price != null && pf.price > peakP) {
        peakP = pf.price;
        peakPriceFrame = idx;
      }
      if (pf.liquidityQuote != null && pf.liquidityQuote > peakL) {
        peakL = pf.liquidityQuote;
        peakLiqFrame = idx;
      }
    }
    if (peakPriceFrame != null) {
      const f = frames[peakPriceFrame]!;
      moments.push({ id: "peak_price", kind: "peak_price", severity: "info", block: f.toBlock, frame: peakPriceFrame, timestamp: f.timestamp, title: "Peak price", description: `${sym} peaked at ${f.pools[pi]!.price!.toPrecision(4)} ${q} per token in this window.` });
      for (let k = peakPriceFrame + 1; k < frames.length; k++) {
        const pr = frames[k]!.pools[pi]!.price;
        if (pr == null || pr <= peakP * 0.1) {
          const fk = frames[k]!;
          const m: ReplayMoment = { id: "price_collapse", kind: "price_collapse", severity: "critical", block: fk.toBlock, frame: k, timestamp: fk.timestamp, title: pr == null ? "Price no longer quotable" : "Price down 90% from peak", description: pr == null ? `The ${sym}/${q} pool was emptied, so it no longer quotes a price.` : `${sym} traded at ${pr.toPrecision(4)} ${q}, ${fmtPct(1 - pr / peakP)} below its peak.` };
          moments.push(m);
          collapse.price = m;
          break;
        }
      }
    }
    if (peakLiqFrame != null && peakL > 0) {
      const f = frames[peakLiqFrame]!;
      moments.push({ id: "peak_liquidity", kind: "peak_liquidity", severity: "info", block: f.toBlock, frame: peakLiqFrame, timestamp: f.timestamp, title: "Peak liquidity", description: `The ${sym}/${q} pool held ${fmtAmt(peakL)} ${q} of value.` });
      for (let k = peakLiqFrame + 1; k < frames.length; k++) {
        const l = frames[k]!.pools[pi]!.liquidityQuote;
        if (l != null && l <= peakL * 0.1) {
          const fk = frames[k]!;
          const m: ReplayMoment = { id: "liquidity_collapse", kind: "liquidity_collapse", severity: "critical", block: fk.toBlock, frame: k, timestamp: fk.timestamp, title: "Liquidity down 90% from peak", description: `The pool held ${fmtAmt(l)} ${q}, ${fmtPct(1 - l / peakL)} less than at its peak.` };
          moments.push(m);
          collapse.liquidity = m;
          break;
        }
      }
    }
  }
  moments.sort((a, b) => a.block - b.block || MOMENT_ORDER.indexOf(a.kind) - MOMENT_ORDER.indexOf(b.kind) || a.id.localeCompare(b.id));

  // --- verdict ----------------------------------------------------------------
  const disclaimer = "A pattern read from onchain events in this window. It describes what happened, not who intended it. Check the linked transactions before drawing conclusions.";
  const pulls = moments.filter((m) => m.kind === "liquidity_removed" && m.severity === "critical");
  const mints = moments.filter((m) => m.kind === "supply_mint" && m.severity === "critical");
  const dumps = moments.filter((m) => m.kind === "big_sell" && m.severity === "critical");
  const collapsed = collapse.price ?? collapse.liquidity;
  const followed = (cause: ReplayMoment) => {
    if (!collapsed) return "";
    const gap = collapsed.block - cause.block;
    const what = collapsed.kind === "price_collapse" ? "the price was down more than 90% from its peak" : "pool liquidity was down more than 90% from its peak";
    return gap <= 0 ? ` In the same block, ${what}.` : ` ${gap} block${gap === 1 ? "" : "s"} later, ${what}.`;
  };
  let verdict: ReplayVerdict;
  if (primaryPool == null || totalBuys + totalSells === 0) {
    verdict = { pattern: "insufficient_data", severity: "info", title: "Not enough trading to replay", summary: pools.length ? "No swaps were found in this window, so there is no price history to read." : "No DEX pool was found for this token on the configured DEXes, so only transfers were replayed.", evidence: [], disclaimer };
  } else if (pulls.length && collapsed) {
    const p = pulls[0]!;
    verdict = { pattern: "liquidity_pulled", severity: "critical", title: "Liquidity pulled", summary: `${p.description}${followed(p)}`, evidence: [p.id, collapsed.id], disclaimer };
  } else if (mints.length && collapsed) {
    verdict = { pattern: "supply_inflation", severity: "critical", title: "Supply inflated after launch", summary: `${mints[0]!.description}${followed(mints[0]!)}`, evidence: [mints[0]!.id, collapsed.id], disclaimer };
  } else if (dumps.length && collapsed) {
    verdict = { pattern: "insider_dump", severity: "critical", title: "Insider dump", summary: `${dumps[0]!.description}${followed(dumps[0]!)}`, evidence: [dumps[0]!.id, collapsed.id], disclaimer };
  } else if (collapsed) {
    verdict = { pattern: "price_collapse", severity: "warn", title: "Collapse without a single cause", summary: `${collapsed.description} No single liquidity pull, mint or insider sell explains it; it built up from many trades.`, evidence: [collapsed.id], disclaimer };
  } else {
    verdict = { pattern: "no_collapse", severity: "info", title: "No collapse in this window", summary: `Neither price nor liquidity fell 90% from its peak between blocks ${from} and ${to}.`, evidence: [], disclaimer };
  }

  // --- early buyers -------------------------------------------------------------
  const earlyBuyers: EarlyBuyer[] = [...buyers.entries()]
    .sort((a, b) => (a[1].first < b[1].first ? -1 : a[1].first > b[1].first ? 1 : 0))
    .slice(0, 25)
    .map(([a, b]) => {
      const bought = toFloat(b.bought, token.decimals);
      const sold = toFloat(b.sold, token.decimals);
      return {
        address: getAddress(a),
        firstBuyBlock: Number(b.first),
        blocksAfterLaunch: launchBlock != null ? Number(b.first - launchBlock) : null,
        bought,
        sold,
        soldShare: bought > 0 ? Math.min(1, sold / bought) : 0,
        balanceAtEnd: startsAtDeployment ? toFloat(balances.get(a) ?? 0n, token.decimals) : null,
        sniper: labelsOf(a).includes("sniper"),
        labels: labelsOf(a),
      };
    });

  if (!startsAtDeployment) limitations.push("Holder counts, concentration and wallet balances need the replay to start at deployment; they are shown as unavailable.");
  limitations.push("Prices and liquidity are in each pool's quote asset, not USD. RADAR has no historical USD price source.");
  limitations.push("Buyers and sellers are the wallets that received tokens from, or sent tokens to, the pool in the same transaction. Router and aggregator hops can hide the end wallet.");

  return {
    chain: { id: chain.id, slug: chain.slug, name: chain.name, explorerUrl: chain.explorerUrl },
    token,
    deployment: dep
      ? measured({ block: Number(dep.block), txHash: deployTx, deployer, timestamp: ts.get(Number(dep.block)) ?? null }, dep.source)
      : unavailable("Deployment block not found: no explorer creation transaction and the RPC does not serve historical state"),
    window: { fromBlock: Number(from), toBlock: Number(to), headBlock: Number(head), requestedToBlock: Number(requestedTo), clamped, startsAtDeployment, logRequests, blocksPerFrame: perFrame },
    pools,
    primaryPool,
    frames,
    events,
    eventsTruncated,
    moments,
    earlyBuyers,
    verdict,
    stats: { buys: totalBuys, sells: totalSells, uniqueBuyers: buyers.size, uniqueSellers: sellers.size, transfers, launchBlock: launchBlock != null ? Number(launchBlock) : null },
    insiders: [...labels.entries()]
      .filter(([, s]) => [...s].some((l) => l !== "sniper" && l !== "token-contract"))
      .map(([a, s]) => ({ address: getAddress(a), labels: [...s] })),
    sources,
    limitations,
    generatedAt: new Date().toISOString(),
  };
}
