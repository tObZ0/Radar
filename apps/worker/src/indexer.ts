import { getAddress, pad, type Address, type Hash, type PublicClient } from "viem";
import type { ChainConfig } from "@radar/chains";
import { TOPICS, decodeLogs, getLogsChunked, getNativeUsdPrice, getTokenMetadata, type ScannedEvent } from "@radar/core";
import {
  getCheckpoint,
  insertPoolEvents,
  insertTransfers,
  recordBlocks,
  rollbackFrom,
  setCheckpoint,
  upsertPool,
  upsertToken,
  type PoolEventInput,
  type PrismaClient,
  type TransferInput,
} from "@radar/db";
import type { Logger } from "pino";

export interface IndexerOptions {
  /** On first start, begin this many blocks behind head (no full-history indexing). */
  initialLookback: number;
  /** Upper bound of blocks processed per tick, to bound catch-up bursts. */
  maxBlocksPerTick: number;
  /** Cap on pools whose events are followed per chain. */
  maxTrackedPools: number;
  /** How many recent block hashes to keep for reorg detection. */
  reorgDepth: number;
  /** Scan full blocks for large native transfers (costly: one eth_getBlockByNumber per block). */
  scanNative: boolean;
  nativeMinUsd: number;
  /** Max blocks fetched with full transactions per tick when scanNative is on. */
  nativeBlocksPerTick: number;
}

export const DEFAULT_INDEXER_OPTIONS: IndexerOptions = {
  initialLookback: 200,
  maxBlocksPerTick: 2_000,
  maxTrackedPools: 300,
  reorgDepth: 64,
  scanNative: false,
  nativeMinUsd: 100_000,
  nativeBlocksPerTick: 25,
};

const STREAM = "main";
const lc = (a: string) => a.toLowerCase();

export interface TickResult {
  fromBlock: bigint;
  toBlock: bigint;
  poolsCreated: number;
  poolEvents: number;
  transfers: number;
  nativeTransfers?: number;
  reorg?: { detectedAt: bigint; rolledBackTo: bigint };
  skipped?: string;
}

/**
 * Scoped, resumable chain indexer. Each tick processes (checkpoint, safeHead]
 * where safeHead = head - confirmations, persisting:
 *   - pools from DEX factory PairCreated/PoolCreated events
 *   - Swap/Mint/Burn events for tracked pools
 *   - ERC-20 transfers touching watched wallets or watched tokens
 * Block hashes are stored so a later tick can detect reorgs and roll back.
 */
export class ChainIndexer {
  private nativeUsd: { value: number | null; at: number } = { value: null, at: 0 };

  constructor(
    private readonly db: PrismaClient,
    private readonly client: PublicClient,
    readonly chain: ChainConfig,
    private readonly log: Logger,
    private readonly opts: IndexerOptions = DEFAULT_INDEXER_OPTIONS,
  ) {}

  async tick(): Promise<TickResult> {
    const head = await this.client.getBlockNumber({ cacheTime: 0 });
    const safeHead = head - BigInt(this.chain.confirmations);
    const cp = await getCheckpoint(this.db, this.chain.id, STREAM);
    let from = cp ? cp.lastBlock + 1n : safeHead - BigInt(this.opts.initialLookback) + 1n;
    if (from < 0n) from = 0n;

    // Reorg detection: the stored hash of our last processed block must still be canonical.
    if (cp && cp.lastHash) {
      const reorg = await this.detectReorg(cp.lastBlock, cp.lastHash);
      if (reorg != null) {
        this.log.warn({ chain: this.chain.slug, at: cp.lastBlock.toString(), ancestor: reorg.toString() }, "reorg detected, rolling back");
        await rollbackFrom(this.db, this.chain.id, reorg + 1n);
        await setCheckpoint(this.db, this.chain.id, STREAM, reorg, await this.hashOf(reorg));
        return { fromBlock: reorg + 1n, toBlock: reorg, poolsCreated: 0, poolEvents: 0, transfers: 0, reorg: { detectedAt: cp.lastBlock, rolledBackTo: reorg } };
      }
    }

    if (from > safeHead) return { fromBlock: from, toBlock: safeHead, poolsCreated: 0, poolEvents: 0, transfers: 0, skipped: "up-to-date" };
    let to = from + BigInt(this.opts.maxBlocksPerTick) - 1n;
    if (to > safeHead) to = safeHead;

    const poolsCreated = await this.ingestFactories(from, to);
    const poolEvents = await this.ingestPoolEvents(from, to);
    const transfers = await this.ingestWatchedTransfers(from, to);
    const nativeTransfers = this.opts.scanNative ? await this.ingestNative(from, to) : 0;

    const toBlock = await this.client.getBlock({ blockNumber: to });
    await recordBlocks(this.db, [{ chainId: this.chain.id, number: to, hash: toBlock.hash!, parentHash: toBlock.parentHash, timestamp: new Date(Number(toBlock.timestamp) * 1000) }]);
    await this.db.indexedBlock.deleteMany({ where: { chainId: this.chain.id, number: { lt: to - BigInt(this.opts.reorgDepth) } } });
    await setCheckpoint(this.db, this.chain.id, STREAM, to, toBlock.hash!);
    return { fromBlock: from, toBlock: to, poolsCreated, poolEvents, transfers, nativeTransfers };
  }

  private async hashOf(n: bigint): Promise<string> {
    return (await this.client.getBlock({ blockNumber: n })).hash!;
  }

  /** Returns the highest common ancestor block if `lastBlock` is no longer canonical, else null. */
  private async detectReorg(lastBlock: bigint, lastHash: string): Promise<bigint | null> {
    const canonical = await this.hashOf(lastBlock).catch(() => null);
    if (canonical == null || lc(canonical) === lc(lastHash)) return null;
    const stored = await this.db.indexedBlock.findMany({ where: { chainId: this.chain.id, number: { lt: lastBlock } }, orderBy: { number: "desc" }, take: this.opts.reorgDepth });
    for (const b of stored) {
      const h = await this.hashOf(b.number).catch(() => null);
      if (h && lc(h) === b.hash) return b.number;
    }
    // No common ancestor within depth: rewind the full reorg window.
    return lastBlock - BigInt(this.opts.reorgDepth);
  }

  private async blockTimes(events: ScannedEvent[]): Promise<Map<bigint, Date>> {
    const nums = [...new Set(events.map((e) => e.blockNumber))];
    const m = new Map<bigint, Date>();
    await Promise.all(
      nums.map(async (n) => {
        const b = await this.client.getBlock({ blockNumber: n });
        m.set(n, new Date(Number(b.timestamp) * 1000));
      }),
    );
    return m;
  }

  private async ingestFactories(from: bigint, to: bigint): Promise<number> {
    if (!this.chain.dexes.length) return 0;
    const logs = await getLogsChunked(this.client, this.chain, {
      address: this.chain.dexes.map((d) => d.factory),
      topics: [[TOPICS.pairCreated, TOPICS.poolCreated]],
      fromBlock: from,
      toBlock: to,
    });
    const events = decodeLogs(logs);
    if (!events.length) return 0;
    const times = await this.blockTimes(events);
    let n = 0;
    for (const e of events) {
      const ev = e.event;
      if (ev.type !== "pair_created" && ev.type !== "pool_created") continue;
      const dex = this.chain.dexes.find((d) => lc(d.factory) === lc(ev.factory));
      if (!dex) continue;
      await upsertPool(this.db, {
        chainId: this.chain.id,
        address: ev.pool,
        dexId: dex.id,
        kind: dex.kind === "uniswap-v2" ? "UNISWAP_V2" : "UNISWAP_V3",
        token0: ev.token0,
        token1: ev.token1,
        fee: ev.type === "pool_created" ? ev.fee : null,
        createdBlock: e.blockNumber,
        createdTx: e.txHash,
        createdAt: times.get(e.blockNumber),
      });
      n++;
      for (const t of [ev.token0, ev.token1]) await this.ensureToken(t, e.blockNumber);
    }
    return n;
  }

  private async ensureToken(address: Address, block: bigint) {
    const exists = await this.db.token.findUnique({ where: { chainId_address: { chainId: this.chain.id, address: lc(address) } } });
    if (exists) return;
    try {
      const m = await getTokenMetadata(this.chain, this.client, address);
      await upsertToken(this.db, { ...m, chainId: this.chain.id, firstSeenBlock: block });
    } catch (e) {
      this.log.debug({ address, err: (e as Error).message }, "token metadata unavailable");
    }
  }

  private async refNativeUsd(): Promise<number | null> {
    if (Date.now() - this.nativeUsd.at < 60_000) return this.nativeUsd.value;
    const r = await getNativeUsdPrice(this.chain, this.client).catch(() => null);
    this.nativeUsd = { value: r && r.available ? r.value : null, at: Date.now() };
    return this.nativeUsd.value;
  }

  /** USD value of a pool event from its stable or wrapped-native leg, if any. */
  private async usdValue(pool: { token0: string; token1: string }, amount0: bigint, amount1: bigint): Promise<number | null> {
    const abs = (x: bigint) => (x < 0n ? -x : x);
    for (const [tok, amt] of [
      [pool.token0, amount0],
      [pool.token1, amount1],
    ] as const) {
      const stable = this.chain.stablecoins.find((s) => lc(s.address) === tok);
      if (stable) return Number(abs(amt)) / 10 ** stable.decimals;
    }
    const wn = this.chain.wrappedNative ? lc(this.chain.wrappedNative) : null;
    if (wn && (pool.token0 === wn || pool.token1 === wn)) {
      const px = await this.refNativeUsd();
      if (px == null) return null;
      const amt = pool.token0 === wn ? amount0 : amount1;
      return (Number(abs(amt)) / 10 ** this.chain.nativeCurrency.decimals) * px;
    }
    return null;
  }

  private async ingestPoolEvents(from: bigint, to: bigint): Promise<number> {
    const pools = await this.db.pool.findMany({
      where: { chainId: this.chain.id },
      orderBy: [{ lastEventAt: { sort: "desc", nulls: "last" } }, { discoveredAt: "desc" }],
      take: this.opts.maxTrackedPools,
    });
    if (!pools.length) return 0;
    const byAddr = new Map(pools.map((p) => [p.address, p]));
    const logs = await getLogsChunked(this.client, this.chain, {
      address: pools.map((p) => getAddress(p.address)),
      topics: [[TOPICS.v2Swap, TOPICS.v3Swap, TOPICS.v2Mint, TOPICS.v2Burn, TOPICS.v3Mint, TOPICS.v3Burn]],
      fromBlock: from,
      toBlock: to,
    });
    const events = decodeLogs(logs);
    if (!events.length) return 0;
    const times = await this.blockTimes(events);
    const rows: PoolEventInput[] = [];
    for (const e of events) {
      const ev = e.event;
      if (!("pool" in ev)) continue;
      const pool = byAddr.get(lc(ev.pool));
      if (!pool) continue;
      let type: PoolEventInput["type"];
      let a0: bigint;
      let a1: bigint;
      let sender: string | null = null;
      let recipient: string | null = null;
      switch (ev.type) {
        case "v2_swap":
          type = "SWAP";
          a0 = ev.amount0In - ev.amount0Out;
          a1 = ev.amount1In - ev.amount1Out;
          sender = ev.sender;
          recipient = ev.to;
          break;
        case "v3_swap":
          type = "SWAP";
          a0 = ev.amount0;
          a1 = ev.amount1;
          sender = ev.sender;
          recipient = ev.recipient;
          break;
        case "v2_mint":
          type = "MINT";
          a0 = ev.amount0;
          a1 = ev.amount1;
          sender = ev.sender;
          break;
        case "v3_mint":
          type = "MINT";
          a0 = ev.amount0;
          a1 = ev.amount1;
          recipient = ev.owner;
          break;
        case "v2_burn":
          type = "BURN";
          a0 = -ev.amount0;
          a1 = -ev.amount1;
          sender = ev.sender;
          recipient = ev.to;
          break;
        case "v3_burn":
          type = "BURN";
          a0 = -ev.amount0;
          a1 = -ev.amount1;
          recipient = ev.owner;
          break;
        default:
          continue;
      }
      rows.push({
        chainId: this.chain.id,
        poolId: pool.id,
        type,
        txHash: e.txHash,
        logIndex: e.logIndex,
        blockNumber: e.blockNumber,
        blockHash: e.blockHash,
        timestamp: times.get(e.blockNumber)!,
        sender,
        recipient,
        amount0: a0,
        amount1: a1,
        // a swap's value = the stable/native leg; for liquidity events likewise one leg ×2 is not assumed
        amountUsd: await this.usdValue(pool, a0, a1),
      });
    }
    const inserted = await insertPoolEvents(this.db, rows);
    const touched = [...new Set(rows.map((r) => r.poolId))];
    for (const id of touched) {
      const last = rows.filter((r) => r.poolId === id).at(-1)!;
      await this.db.pool.update({ where: { id }, data: { lastEventAt: last.timestamp } });
    }
    await this.refreshReserves(pools.filter((p) => touched.includes(p.id) && p.kind === "UNISWAP_V2"));
    return inserted;
  }

  private async refreshReserves(pools: { id: string; address: string }[]) {
    const abi = [{ type: "function", name: "getReserves", stateMutability: "view", inputs: [], outputs: [{ type: "uint112" }, { type: "uint112" }, { type: "uint32" }] }] as const;
    await Promise.all(
      pools.map(async (p) => {
        try {
          const [r0, r1] = await this.client.readContract({ address: getAddress(p.address), abi, functionName: "getReserves" });
          await this.db.pool.update({ where: { id: p.id }, data: { reserve0: r0.toString(), reserve1: r1.toString() } });
        } catch {
          /* non-standard pair */
        }
      }),
    );
  }

  /** Addresses users watch (watchlists + alert targets) on this chain. */
  async watchedAddresses(): Promise<{ wallets: string[]; tokens: string[] }> {
    const [items, rules] = await Promise.all([
      this.db.watchlistItem.findMany({ where: { chainId: this.chain.id, kind: { in: ["WALLET", "TOKEN", "DEPLOYER"] } }, select: { kind: true, address: true } }),
      this.db.alertRule.findMany({ where: { chainId: this.chain.id, enabled: true }, select: { type: true, target: true } }),
    ]);
    const wallets = new Set<string>();
    const tokens = new Set<string>();
    for (const i of items) (i.kind === "TOKEN" ? tokens : wallets).add(lc(i.address));
    for (const r of rules) {
      if (r.type === "WALLET_TRANSFER" || r.type === "NEW_CONTRACT") wallets.add(lc(r.target));
    }
    return { wallets: [...wallets].slice(0, 500), tokens: [...tokens].slice(0, 200) };
  }

  private async ingestWatchedTransfers(from: bigint, to: bigint): Promise<number> {
    const { wallets, tokens } = await this.watchedAddresses();
    if (!wallets.length && !tokens.length) return 0;
    const all: ScannedEvent[] = [];
    if (wallets.length) {
      const padded = wallets.map((w) => pad(w as Hash, { size: 32 }));
      // Two queries: watched as sender, watched as recipient. Chunk to keep topic arrays small.
      for (let i = 0; i < padded.length; i += 50) {
        const group = padded.slice(i, i + 50);
        const [out, inc] = await Promise.all([
          getLogsChunked(this.client, this.chain, { topics: [TOPICS.transfer, group], fromBlock: from, toBlock: to }),
          getLogsChunked(this.client, this.chain, { topics: [TOPICS.transfer, null, group], fromBlock: from, toBlock: to }),
        ]);
        all.push(...decodeLogs([...out, ...inc]));
      }
    }
    if (tokens.length) {
      all.push(...decodeLogs(await getLogsChunked(this.client, this.chain, { address: tokens.map((t) => getAddress(t)), topics: [TOPICS.transfer], fromBlock: from, toBlock: to })));
    }
    const transfers = all.filter((e) => e.event.type === "transfer");
    if (!transfers.length) return 0;
    const times = await this.blockTimes(transfers);
    const rows: TransferInput[] = transfers.map((e) => {
      const ev = e.event as Extract<ScannedEvent["event"], { type: "transfer" }>;
      const stable = this.chain.stablecoins.find((s) => lc(s.address) === lc(ev.token));
      return {
        chainId: this.chain.id,
        txHash: e.txHash,
        logIndex: e.logIndex,
        blockNumber: e.blockNumber,
        blockHash: e.blockHash,
        timestamp: times.get(e.blockNumber)!,
        token: ev.token,
        from: ev.from,
        to: ev.to,
        value: ev.value,
        valueUsd: stable ? Number(ev.value) / 10 ** stable.decimals : null,
      };
    });
    return insertTransfers(this.db, rows);
  }

  /**
   * Native transfers: scans the newest `nativeBlocksPerTick` blocks of the range
   * (older blocks in a large catch-up are skipped, not guessed) and stores
   * transactions ≥ nativeMinUsd or touching watched wallets.
   */
  private async ingestNative(from: bigint, to: bigint): Promise<number> {
    const px = await this.refNativeUsd();
    const { wallets } = await this.watchedAddresses();
    const watched = new Set(wallets);
    if (px == null && !watched.size) return 0;
    const start = to - BigInt(this.opts.nativeBlocksPerTick) + 1n > from ? to - BigInt(this.opts.nativeBlocksPerTick) + 1n : from;
    const rows: { chainId: number; hash: string; blockNumber: bigint; timestamp: Date; from: string; to: string | null; value: string; valueUsd: number | null }[] = [];
    for (let n = start; n <= to; n++) {
      const b = await this.client.getBlock({ blockNumber: n, includeTransactions: true });
      for (const tx of b.transactions) {
        if (tx.value === 0n) continue;
        const usd = px != null ? (Number(tx.value) / 10 ** this.chain.nativeCurrency.decimals) * px : null;
        const isWatched = watched.has(lc(tx.from)) || (tx.to != null && watched.has(lc(tx.to)));
        if (!isWatched && (usd == null || usd < this.opts.nativeMinUsd)) continue;
        rows.push({ chainId: this.chain.id, hash: lc(tx.hash), blockNumber: n, timestamp: new Date(Number(b.timestamp) * 1000), from: lc(tx.from), to: tx.to ? lc(tx.to) : null, value: tx.value.toString(), valueUsd: usd });
      }
    }
    if (!rows.length) return 0;
    return (await this.db.transaction.createMany({ data: rows, skipDuplicates: true })).count;
  }
}
