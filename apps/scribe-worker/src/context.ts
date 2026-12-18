import { chainSources, protocolIndexers, llmConfigFromEnv, ScribeLLM, xCredentialsFromEnv, XClient, DEFAULT_DETECTOR_CONFIG, type ChainSource, type EsploraSource, type ProtocolIndexer, type DetectorConfig } from "@scribe/core";
import { prisma, agentLog, type PrismaClient, type LogLevel } from "@scribe/db";
import { randomBytes } from "node:crypto";

export type Ctx = {
  db: PrismaClient;
  chain: ChainSource;
  esplora: EsploraSource;
  indexers: ProtocolIndexer[];
  llm: ScribeLLM | null;
  x: XClient | null;
  workerId: string;
  env: {
    initialBackfill: number;
    maxBlocksPerTick: number;
    reorgDepth: number;
    resolveRunesPerBlock: number;
    explorerUrl: string;
  };
  log: (level: LogLevel, component: string, message: string, data?: Record<string, unknown>) => Promise<void>;
};

export function createContext(env: Record<string, string | undefined> = process.env, db: PrismaClient = prisma): Ctx {
  const { primary, esplora } = chainSources(env);
  const llmCfg = llmConfigFromEnv(env);
  const xCreds = xCredentialsFromEnv(env);
  return {
    db,
    chain: primary,
    esplora,
    indexers: protocolIndexers(env),
    llm: llmCfg ? new ScribeLLM(llmCfg) : null,
    x: xCreds ? new XClient(xCreds) : null,
    workerId: `worker-${randomBytes(4).toString("hex")}`,
    env: {
      initialBackfill: Number(env.SCRIBE_INITIAL_BACKFILL_BLOCKS ?? 3),
      maxBlocksPerTick: Number(env.SCRIBE_MAX_BLOCKS_PER_TICK ?? 6),
      reorgDepth: Number(env.SCRIBE_REORG_DEPTH ?? 12),
      resolveRunesPerBlock: Number(env.SCRIBE_RESOLVE_RUNES_PER_BLOCK ?? 25),
      explorerUrl: env.SCRIBE_EXPLORER_URL ?? "https://mempool.space",
    },
    log: (level, component, message, data) => agentLog(db, level, component, message, data),
  };
}

export function detectorConfig(stored: unknown): DetectorConfig {
  return { ...DEFAULT_DETECTOR_CONFIG, ...((stored && typeof stored === "object" ? stored : {}) as Partial<DetectorConfig>) };
}

export async function setActivity(ctx: Ctx, activity: string | null) {
  await ctx.db.agentState.update({ where: { id: 1 }, data: { currentActivity: activity } }).catch(() => undefined);
}
