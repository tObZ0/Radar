/**
 * One-shot indexing: `pnpm --filter @rune/worker index:once [blocks]`.
 * Indexes up to N blocks (default MAX_BLOCKS_PER_TICK) and exits.
 */
import pino from "pino";
import { prisma } from "@rune/db";
import { blockSourceFromEnv } from "@rune/providers";
import { loadConfig } from "./config";
import { RunesIndexer } from "./indexer";
import { PgRuneStore } from "./store";

const cfg = loadConfig();
const log = pino({ level: cfg.LOG_LEVEL });
const source = blockSourceFromEnv();
const store = new PgRuneStore(prisma, (t, v) => source.prevout(t, v));
const blocks = Number(process.argv[2] ?? cfg.MAX_BLOCKS_PER_TICK);
const indexer = new RunesIndexer(store, source, {
  network: cfg.BITCOIN_NETWORK,
  mode: cfg.INDEX_MODE,
  startHeight: cfg.INDEX_START_HEIGHT,
  windowBlocks: cfg.INDEX_WINDOW_BLOCKS,
  maxBlocksPerTick: blocks,
}, log);

const r = await indexer.tick();
log.info(r, "done");
await prisma.$disconnect();
