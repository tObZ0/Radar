import { type Network, firstRuneHeight, genesisRune, parseBlock, processBlock, type Block } from "@rune/protocol";
import type { BlockSource } from "@rune/providers";
import type { Logger } from "pino";
import { PgRuneStore } from "./store";

export interface IndexerOptions {
  network: Network;
  /** "full" starts at the first rune height (exact for every rune); "window" starts near the tip. */
  mode: "full" | "window";
  /** Explicit start height (window mode). Defaults to tip − windowBlocks. */
  startHeight?: number;
  windowBlocks?: number;
  maxBlocksPerTick: number;
  /** Max reorg depth searched before giving up and alerting. */
  maxReorgDepth?: number;
  prefetch?: number;
}

export interface TickResult {
  tip: number;
  height: number;
  indexed: number;
  reorg: number | null;
}

/**
 * Follows the chain block by block: fetch → verify linkage → run the Runes
 * engine → persist atomically. Detects reorgs by parent-hash mismatch and
 * rolls back to the fork point before continuing.
 */
export class RunesIndexer {
  private pending = new Map<number, Promise<{ hash: string; block: Block }>>();

  constructor(
    readonly store: PgRuneStore,
    readonly source: BlockSource,
    readonly opts: IndexerOptions,
    private readonly log: Logger,
  ) {}

  async ensureInit(): Promise<void> {
    const st = await this.store.state();
    if (st) {
      if (st.network !== this.opts.network) throw new Error(`index was built for ${st.network}, configured for ${this.opts.network}`);
      return;
    }
    const first = firstRuneHeight(this.opts.network);
    let start = first;
    if (this.opts.mode === "window") {
      const tip = await this.source.tipHeight();
      start = Math.max(first, this.opts.startHeight ?? tip - (this.opts.windowBlocks ?? 144) + 1);
    }
    const genesis = genesisRune(this.opts.network);
    await this.store.init({ network: this.opts.network, mode: start === first ? "full" : "window", startHeight: start, source: this.source.name, genesis });
    this.log.info({ start, mode: start === first ? "full" : "window" }, "initialized runes index");
  }

  private fetch(height: number) {
    let p = this.pending.get(height);
    if (!p) {
      p = (async () => {
        const hash = await this.source.blockHash(height);
        const raw = await this.source.rawBlock(hash);
        const block = parseBlock(raw);
        if (block.header.hash !== hash) throw new Error(`block ${height}: header hash ${block.header.hash} ≠ ${hash}`);
        return { hash, block };
      })();
      p.catch(() => this.pending.delete(height));
      this.pending.set(height, p);
    }
    return p;
  }

  async tick(): Promise<TickResult> {
    await this.ensureInit();
    const tip = await this.source.tipHeight();
    let st = (await this.store.state())!;
    let indexed = 0;
    let reorg: number | null = null;
    const prefetch = this.opts.prefetch ?? 3;

    while (st.height < tip && indexed < this.opts.maxBlocksPerTick) {
      const h = st.height + 1;
      for (let k = h; k < Math.min(tip, h + prefetch - 1) + 1; k++) void this.fetch(k).catch(() => {});
      const { block } = await this.fetch(h);
      this.pending.delete(h);

      if (st.hash && block.header.prevHash !== st.hash) {
        reorg = await this.handleReorg(st.height);
        this.pending.clear();
        st = (await this.store.state())!;
        continue;
      }

      const t0 = Date.now();
      const fx = await processBlock(block, h, this.store.context(st.runeCount), this.opts.network);
      await this.store.apply(fx, { txCount: block.transactions.length, complete: true });
      st = (await this.store.state())!;
      indexed++;
      this.log.info(
        { height: h, txs: block.transactions.length, runestones: fx.runestones, etched: fx.etched.length, outputs: fx.created.length, ms: Date.now() - t0 },
        "indexed block",
      );
    }
    return { tip, height: st.height, indexed, reorg };
  }

  /** Walks back until stored and source hashes agree, then rolls back to that height. */
  private async handleReorg(height: number): Promise<number> {
    const st = (await this.store.state())!;
    const floor = Math.max(st.startHeight - 1, height - (this.opts.maxReorgDepth ?? 100));
    for (let h = height; h > floor; h--) {
      const ours = await this.store.hashAt(h);
      const theirs = await this.source.blockHash(h);
      if (ours === theirs) {
        this.log.warn({ forkPoint: h, depth: height - h }, "reorg detected; rolling back");
        await this.store.rollbackTo(h);
        return h;
      }
    }
    this.log.warn({ floor }, "reorg deeper than search window; rolling back to floor");
    await this.store.rollbackTo(floor);
    return floor;
  }
}
