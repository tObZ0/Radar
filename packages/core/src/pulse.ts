import type { PublicClient } from "viem";
import type { ChainConfig } from "@radar/chains";
import { ProviderError, classifyRpcError } from "./errors";

/**
 * Chain Pulse: a live activity snapshot computed from the most recent blocks,
 * read straight from JSON-RPC. Built for fast chains like Elysium (~100 ms
 * blocks) where "what is hot right now" is best answered by sampling the head.
 * Every figure is measured over the sampled window, which is reported with it.
 */

export interface PulseTx {
  hash: string;
  from: string;
  to: string | null;
  input: string;
}

export interface PulseBlock {
  number: bigint;
  timestamp: bigint;
  gasUsed: bigint;
  gasLimit: bigint;
  baseFeePerGas?: bigint | null;
  transactions: PulseTx[];
}

export interface RankedAddress {
  address: string;
  txCount: number;
  share: number;
}

export interface PulseSummary {
  window: {
    fromBlock: string;
    toBlock: string;
    blocks: number;
    /** Seconds between the first and last sampled block timestamps. */
    seconds: number;
  };
  head: { number: string; timestamp: number };
  /** Null when the window spans less than one second of timestamps. */
  avgBlockTimeMs: number | null;
  txCount: number;
  txPerSecond: number | null;
  gasUsed: string;
  mgasPerSecond: number | null;
  /** Mean of gasUsed / gasLimit across sampled blocks, 0..1. */
  avgBlockFullness: number | null;
  /** Latest block's base fee in wei, null if the chain does not report one. */
  baseFeeWei: string | null;
  /** Sum of baseFee × gasUsed over the window, in wei. Null without base fees. */
  baseFeePaidWei: string | null;
  uniqueSenders: number;
  uniqueRecipients: number;
  /** Contract-creation transactions (to = null). Addresses are filled in by fetchChainPulse. */
  deployments: { hash: string; deployer: string; blockNumber: string; contract: string | null }[];
  topContracts: RankedAddress[];
  topSenders: RankedAddress[];
  /** 4-byte selectors called most often, a rough proxy for what is trending. */
  topMethods: { selector: string; txCount: number; share: number }[];
}

const rank = (counts: Map<string, number>, total: number, limit: number): RankedAddress[] =>
  [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([address, txCount]) => ({ address, txCount, share: total ? txCount / total : 0 }));

const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);

/** Pure aggregation over already-fetched blocks. Blocks may arrive in any order. */
export function summarizeBlocks(input: PulseBlock[], opts: { top?: number } = {}): PulseSummary {
  if (!input.length) throw new Error("summarizeBlocks needs at least one block");
  const top = opts.top ?? 10;
  const blocks = [...input].sort((a, b) => (a.number < b.number ? -1 : a.number > b.number ? 1 : 0));
  const first = blocks[0]!;
  const last = blocks[blocks.length - 1]!;
  const seconds = Number(last.timestamp - first.timestamp);

  let txCount = 0;
  let gasUsed = 0n;
  let fullness = 0;
  let fullnessN = 0;
  let baseFeePaid: bigint | null = 0n;
  const senders = new Map<string, number>();
  const recipients = new Map<string, number>();
  const methods = new Map<string, number>();
  const deployments: PulseSummary["deployments"] = [];

  for (const b of blocks) {
    gasUsed += b.gasUsed;
    if (b.gasLimit > 0n) {
      fullness += Number((b.gasUsed * 10_000n) / b.gasLimit) / 10_000;
      fullnessN++;
    }
    if (b.baseFeePerGas == null) baseFeePaid = null;
    else if (baseFeePaid != null) baseFeePaid += b.baseFeePerGas * b.gasUsed;
    for (const tx of b.transactions) {
      txCount++;
      const from = tx.from.toLowerCase();
      bump(senders, from);
      if (tx.to == null) {
        deployments.push({ hash: tx.hash, deployer: from, blockNumber: b.number.toString(), contract: null });
        continue;
      }
      bump(recipients, tx.to.toLowerCase());
      if (tx.input && tx.input.length >= 10) bump(methods, tx.input.slice(0, 10).toLowerCase());
    }
  }

  // A recipient only counts as a "contract" here if it received calldata at
  // least once; plain value transfers to wallets are excluded.
  const called = new Map<string, number>();
  for (const b of blocks)
    for (const tx of b.transactions)
      if (tx.to && tx.input && tx.input !== "0x") bump(called, tx.to.toLowerCase());

  const intervals = blocks.length - 1;
  return {
    window: { fromBlock: first.number.toString(), toBlock: last.number.toString(), blocks: blocks.length, seconds },
    head: { number: last.number.toString(), timestamp: Number(last.timestamp) },
    avgBlockTimeMs: intervals > 0 && seconds > 0 ? (seconds * 1000) / intervals : null,
    txCount,
    txPerSecond: seconds > 0 ? txCount / seconds : null,
    gasUsed: gasUsed.toString(),
    mgasPerSecond: seconds > 0 ? Number(gasUsed) / 1e6 / seconds : null,
    avgBlockFullness: fullnessN ? fullness / fullnessN : null,
    baseFeeWei: last.baseFeePerGas == null ? null : last.baseFeePerGas.toString(),
    baseFeePaidWei: baseFeePaid == null ? null : baseFeePaid.toString(),
    uniqueSenders: senders.size,
    uniqueRecipients: recipients.size,
    deployments,
    topContracts: rank(called, txCount, top),
    topSenders: rank(senders, txCount, top),
    topMethods: [...methods.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, top)
      .map(([selector, n]) => ({ selector, txCount: n, share: txCount ? n / txCount : 0 })),
  };
}

export interface ChainPulse extends PulseSummary {
  chain: { id: number; slug: string; name: string; symbol: string; testnet: boolean };
  /** Throughput target published for the chain, if any, for context in the UI. */
  targetMgasPerSecond: number | null;
  generatedAt: string;
}

const TARGET_MGAS: Record<number, number> = {
  // Kinetiq's stated Elysium throughput target.
  99901: 300,
  99801: 300,
};

/** Fetch the latest `blocks` blocks (with transactions) and summarize them. */
export async function fetchChainPulse(chain: ChainConfig, client: PublicClient, opts: { blocks?: number; top?: number } = {}): Promise<ChainPulse> {
  const n = Math.max(2, Math.min(opts.blocks ?? 50, 200));
  let head: bigint;
  try {
    head = await client.getBlockNumber({ cacheTime: 0 });
  } catch (e) {
    throw new ProviderError(classifyRpcError(e), `Could not read ${chain.name} head block: ${(e as Error).message.split("\n")[0]}`);
  }
  const start = head - BigInt(n - 1) < 0n ? 0n : head - BigInt(n - 1);
  const numbers: bigint[] = [];
  for (let b = start; b <= head; b++) numbers.push(b);

  const raw = await Promise.all(numbers.map((blockNumber) => client.getBlock({ blockNumber, includeTransactions: true }).catch(() => null)));
  const blocks: PulseBlock[] = raw
    .filter((b): b is NonNullable<typeof b> => b != null)
    .map((b) => ({
      number: b.number!,
      timestamp: b.timestamp,
      gasUsed: b.gasUsed,
      gasLimit: b.gasLimit,
      baseFeePerGas: b.baseFeePerGas ?? null,
      transactions: b.transactions.map((t) => ({ hash: t.hash, from: t.from, to: t.to ?? null, input: t.input })),
    }));
  if (!blocks.length) throw new ProviderError("RPC_UNAVAILABLE", `No ${chain.name} blocks could be read`);

  const summary = summarizeBlocks(blocks, opts);
  // Resolve created contract addresses from receipts (deployments are rare, so this stays cheap).
  await Promise.all(
    summary.deployments.slice(0, 25).map(async (d) => {
      const r = await client.getTransactionReceipt({ hash: d.hash as `0x${string}` }).catch(() => null);
      d.contract = r?.contractAddress?.toLowerCase() ?? null;
    }),
  );

  return {
    ...summary,
    chain: { id: chain.id, slug: chain.slug, name: chain.name, symbol: chain.nativeCurrency.symbol, testnet: chain.testnet },
    targetMgasPerSecond: TARGET_MGAS[chain.id] ?? null,
    generatedAt: new Date().toISOString(),
  };
}
