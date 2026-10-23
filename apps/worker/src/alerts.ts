import { getAddress, type PublicClient } from "viem";
import type { ChainConfig } from "@radar/chains";
import { TOPICS, decodeLogs, getLogsChunked, getTokenMarket, getTokenMetadata, withExplorer, explorerProviders } from "@radar/core";
import type { AlertRule, PrismaClient, Prisma } from "@radar/db";
import type { Logger } from "pino";
import { z } from "zod";

const lc = (a: string) => a.toLowerCase();

/** Per-type parameter schemas. Shared with the API through the same field names. */
export const alertParamSchemas = {
  WALLET_TRANSFER: z.object({ minUsd: z.number().nonnegative().optional(), minAmount: z.string().regex(/^\d+(\.\d+)?$/).optional(), token: z.string().optional(), direction: z.enum(["in", "out", "any"]).default("any") }),
  LARGE_SWAP: z.object({ minUsd: z.number().positive() }),
  LIQUIDITY_REMOVAL: z.object({ minUsd: z.number().nonnegative().default(0) }),
  NEW_CONTRACT: z.object({}),
  OWNERSHIP_CHANGE: z.object({}),
  PRICE_MOVE: z.object({ pct: z.number().positive().max(10_000), windowMin: z.number().int().min(5).max(10_080).default(60) }),
  HOLDER_CONCENTRATION: z.object({ top10ChangePct: z.number().positive().max(100) }),
} as const;

export interface FiredAlert {
  dedupeKey: string;
  title: string;
  body: string;
  payload: Record<string, unknown>;
}

interface RuleState {
  lastBlock?: string;
  refPrice?: number;
  refAt?: number;
  refTop10?: number;
  seenContracts?: string[];
}

/**
 * Evaluates enabled alert rules for one chain against indexed data and live
 * reads. Every fired alert is inserted with a (ruleId, dedupeKey) unique key so
 * re-evaluation after a crash or retry never duplicates notifications.
 */
export class AlertEvaluator {
  constructor(
    private readonly db: PrismaClient,
    private readonly client: PublicClient,
    private readonly chain: ChainConfig,
    private readonly log: Logger,
    private readonly onFired: (eventId: string, userId: string) => Promise<void> = async () => {},
  ) {}

  async evaluateAll(): Promise<{ evaluated: number; fired: number; errors: number }> {
    const rules = await this.db.alertRule.findMany({ where: { chainId: this.chain.id, enabled: true } });
    let fired = 0;
    let errors = 0;
    const cp = await this.db.indexerCheckpoint.findUnique({ where: { chainId_stream: { chainId: this.chain.id, stream: "main" } } });
    const indexedTo = cp?.lastBlock ?? null;
    for (const rule of rules) {
      try {
        fired += await this.evaluate(rule, indexedTo);
      } catch (e) {
        errors++;
        this.log.warn({ rule: rule.id, err: (e as Error).message }, "alert evaluation failed");
      }
    }
    return { evaluated: rules.length, fired, errors };
  }

  async evaluate(rule: AlertRule, indexedTo: bigint | null): Promise<number> {
    const state = (rule.state ?? {}) as RuleState;
    let alerts: FiredAlert[] = [];
    let next: RuleState = { ...state };
    // Event-driven rules read indexed rows in (state.lastBlock, indexedTo].
    const since = state.lastBlock != null ? BigInt(state.lastBlock) : indexedTo != null ? indexedTo : null;
    switch (rule.type) {
      case "WALLET_TRANSFER":
        if (indexedTo == null || since == null) break;
        alerts = await this.walletTransfers(rule, since, indexedTo);
        next.lastBlock = indexedTo.toString();
        break;
      case "LARGE_SWAP":
      case "LIQUIDITY_REMOVAL":
        if (indexedTo == null || since == null) break;
        alerts = await this.poolEvents(rule, since, indexedTo);
        next.lastBlock = indexedTo.toString();
        break;
      case "OWNERSHIP_CHANGE": {
        const head = await this.client.getBlockNumber({ cacheTime: 0 });
        const from = state.lastBlock ? BigInt(state.lastBlock) + 1n : head - 50n;
        if (from <= head) alerts = await this.ownership(rule, from < 0n ? 0n : from, head);
        next.lastBlock = head.toString();
        break;
      }
      case "NEW_CONTRACT":
        ({ alerts, next } = await this.newContracts(rule, state));
        break;
      case "PRICE_MOVE":
        ({ alerts, next } = await this.priceMove(rule, state));
        break;
      case "HOLDER_CONCENTRATION":
        ({ alerts, next } = await this.concentration(rule, state));
        break;
    }

    const now = new Date();
    const cooling = rule.lastTriggeredAt && now.getTime() - rule.lastTriggeredAt.getTime() < rule.cooldownSec * 1000;
    let count = 0;
    for (const a of cooling ? [] : alerts.slice(0, 20)) {
      const created = await this.db.alertEvent
        .create({ data: { ruleId: rule.id, dedupeKey: a.dedupeKey, title: a.title, body: a.body, payload: a.payload as Prisma.InputJsonValue } })
        .catch((e: { code?: string }) => {
          if (e.code === "P2002") return null; // already fired for this event
          throw e;
        });
      if (!created) continue;
      count++;
      await this.onFired(created.id, rule.userId);
    }
    await this.db.alertRule.update({
      where: { id: rule.id },
      data: { state: next as Prisma.InputJsonValue, lastEvaluatedAt: now, ...(count ? { lastTriggeredAt: now } : {}) },
    });
    return count;
  }

  private explorerTx(hash: string) {
    return `${this.chain.explorerUrl}/tx/${hash}`;
  }

  private async walletTransfers(rule: AlertRule, since: bigint, to: bigint): Promise<FiredAlert[]> {
    const p = alertParamSchemas.WALLET_TRANSFER.parse(rule.params);
    const target = lc(rule.target);
    const where: Prisma.TokenTransferWhereInput = {
      chainId: rule.chainId,
      blockNumber: { gt: since, lte: to },
      ...(p.direction === "in" ? { to: target } : p.direction === "out" ? { from: target } : { OR: [{ from: target }, { to: target }] }),
      ...(p.token ? { token: lc(p.token) } : {}),
    };
    const rows = await this.db.tokenTransfer.findMany({ where, orderBy: { blockNumber: "asc" }, take: 200 });
    const out: FiredAlert[] = [];
    const meta = new Map<string, { symbol: string | null; decimals: number }>();
    for (const r of rows) {
      if (!meta.has(r.token)) {
        const t = await this.db.token.findUnique({ where: { chainId_address: { chainId: rule.chainId, address: r.token } } });
        if (t) meta.set(r.token, { symbol: t.symbol, decimals: t.decimals });
        else {
          const m = await getTokenMetadata(this.chain, this.client, getAddress(r.token)).catch(() => null);
          meta.set(r.token, { symbol: m?.symbol ?? null, decimals: m?.decimals ?? 18 });
        }
      }
      const m = meta.get(r.token)!;
      const amount = Number(r.value.toFixed()) / 10 ** m.decimals;
      if (p.minUsd != null && (r.valueUsd == null || r.valueUsd < p.minUsd)) continue;
      if (p.minAmount != null && amount < Number(p.minAmount)) continue;
      const dir = r.to === target ? "received" : "sent";
      out.push({
        dedupeKey: `tx:${r.txHash}:${r.logIndex}`,
        title: `Wallet ${dir} ${amount.toLocaleString(undefined, { maximumFractionDigits: 4 })} ${m.symbol ?? "tokens"}`,
        body: `${rule.target.slice(0, 10)}… ${dir} ${m.symbol ?? r.token}${r.valueUsd != null ? ` (~$${Math.round(r.valueUsd).toLocaleString()})` : ""} in block ${r.blockNumber}.`,
        payload: { txHash: r.txHash, url: this.explorerTx(r.txHash), token: r.token, from: r.from, to: r.to, value: r.value.toFixed(), valueUsd: r.valueUsd, blockNumber: r.blockNumber.toString() },
      });
    }
    return out;
  }

  private async poolEvents(rule: AlertRule, since: bigint, to: bigint): Promise<FiredAlert[]> {
    const target = lc(rule.target);
    const isSwap = rule.type === "LARGE_SWAP";
    const minUsd = isSwap ? alertParamSchemas.LARGE_SWAP.parse(rule.params).minUsd : alertParamSchemas.LIQUIDITY_REMOVAL.parse(rule.params).minUsd;
    // Target may be a pool address or a token (all pools containing it).
    const pools = await this.db.pool.findMany({ where: { chainId: rule.chainId, OR: [{ address: target }, { token0: target }, { token1: target }] }, select: { id: true, address: true } });
    if (!pools.length) return [];
    const rows = await this.db.poolEvent.findMany({
      where: {
        poolId: { in: pools.map((p) => p.id) },
        type: isSwap ? "SWAP" : "BURN",
        blockNumber: { gt: since, lte: to },
        ...(minUsd > 0 ? { amountUsd: { gte: minUsd } } : {}),
      },
      include: { pool: { select: { address: true } } },
      orderBy: { blockNumber: "asc" },
      take: 200,
    });
    return rows.map((r) => ({
      dedupeKey: `tx:${r.txHash}:${r.logIndex}`,
      title: isSwap ? `Large swap${r.amountUsd != null ? ` ~$${Math.round(r.amountUsd).toLocaleString()}` : ""}` : `Liquidity removed${r.amountUsd != null ? ` ~$${Math.round(r.amountUsd).toLocaleString()}` : ""}`,
      body: `${isSwap ? "Swap" : "Burn"} in pool ${r.pool.address.slice(0, 10)}… at block ${r.blockNumber}.`,
      payload: { txHash: r.txHash, url: this.explorerTx(r.txHash), pool: r.pool.address, amount0: r.amount0.toFixed(), amount1: r.amount1.toFixed(), amountUsd: r.amountUsd, blockNumber: r.blockNumber.toString() },
    }));
  }

  private async ownership(rule: AlertRule, from: bigint, to: bigint): Promise<FiredAlert[]> {
    const logs = await getLogsChunked(this.client, this.chain, { address: getAddress(rule.target), topics: [TOPICS.ownershipTransferred], fromBlock: from, toBlock: to });
    return decodeLogs(logs).flatMap((e) =>
      e.event.type === "ownership_transferred"
        ? [
            {
              dedupeKey: `tx:${e.txHash}:${e.logIndex}`,
              title: "Ownership transferred",
              body: `Owner of ${rule.target.slice(0, 10)}… changed from ${e.event.previousOwner} to ${e.event.newOwner}.`,
              payload: { txHash: e.txHash, url: this.explorerTx(e.txHash), previousOwner: e.event.previousOwner, newOwner: e.event.newOwner, blockNumber: e.blockNumber.toString() },
            },
          ]
        : [],
    );
  }

  /** Polls the explorer for contract creations by the target deployer. The first run only records a baseline. */
  private async newContracts(rule: AlertRule, state: RuleState): Promise<{ alerts: FiredAlert[]; next: RuleState }> {
    if (!explorerProviders(this.chain).length) return { alerts: [], next: state };
    const { data } = await withExplorer(this.chain, async (p) => {
      const txs = await p.txList(getAddress(rule.target));
      const internal = await p.internalCreates(getAddress(rule.target)).catch(() => []);
      return [
        ...txs.items.filter((t) => t.createdContract).map((t) => ({ address: t.createdContract!, hash: t.hash, block: t.blockNumber, ts: t.timestamp, relation: "DIRECT" as const })),
        ...internal.map((t) => ({ address: t.contract, hash: t.hash, block: t.blockNumber, ts: t.timestamp, relation: "FACTORY_TRACE" as const })),
      ];
    });
    for (const d of data) {
      await this.db.contractDeployment.upsert({
        where: { chainId_address: { chainId: rule.chainId, address: lc(d.address) } },
        create: { chainId: rule.chainId, address: lc(d.address), deployer: lc(rule.target), txHash: d.hash, blockNumber: BigInt(d.block), timestamp: new Date(d.ts * 1000), relation: d.relation },
        update: {},
      });
    }
    const seen = new Set(state.seenContracts ?? []);
    const baseline = state.seenContracts == null;
    const fresh = data.filter((d) => !seen.has(lc(d.address)));
    const next = { ...state, seenContracts: [...new Set([...seen, ...data.map((d) => lc(d.address))])].slice(-500) };
    if (baseline) return { alerts: [], next };
    return {
      next,
      alerts: fresh.map((d) => ({
        dedupeKey: `contract:${lc(d.address)}`,
        title: "New contract deployed",
        body: `${rule.target.slice(0, 10)}… deployed ${d.address}${d.relation === "FACTORY_TRACE" ? " via a factory (trace)" : ""}.`,
        payload: { address: d.address, txHash: d.hash, url: this.explorerTx(d.hash), relation: d.relation },
      })),
    };
  }

  private async priceMove(rule: AlertRule, state: RuleState): Promise<{ alerts: FiredAlert[]; next: RuleState }> {
    const p = alertParamSchemas.PRICE_MOVE.parse(rule.params);
    const meta = await getTokenMetadata(this.chain, this.client, getAddress(rule.target));
    const market = await getTokenMarket(this.chain, this.client, meta.address, meta.decimals);
    if (!market.priceUsd.available) return { alerts: [], next: state };
    const price = market.priceUsd.value;
    const now = Date.now();
    if (state.refPrice == null || state.refAt == null || now - state.refAt > p.windowMin * 60_000) {
      return { alerts: [], next: { ...state, refPrice: price, refAt: now } };
    }
    const change = ((price - state.refPrice) / state.refPrice) * 100;
    if (Math.abs(change) < p.pct) return { alerts: [], next: state };
    return {
      next: { ...state, refPrice: price, refAt: now },
      alerts: [
        {
          dedupeKey: `price:${Math.floor(now / 60_000)}`,
          title: `${meta.symbol ?? "Token"} ${change > 0 ? "up" : "down"} ${Math.abs(change).toFixed(2)}%`,
          body: `Price moved from $${state.refPrice.toPrecision(6)} to $${price.toPrecision(6)} (${market.priceUsd.source}).`,
          payload: { from: state.refPrice, to: price, changePct: change, source: market.priceUsd.source },
        },
      ],
    };
  }

  private async concentration(rule: AlertRule, state: RuleState): Promise<{ alerts: FiredAlert[]; next: RuleState }> {
    const p = alertParamSchemas.HOLDER_CONCENTRATION.parse(rule.params);
    const meta = await getTokenMetadata(this.chain, this.client, getAddress(rule.target));
    const { data } = await withExplorer(this.chain, (prov) => prov.tokenHolders(meta.address, 20));
    const total = BigInt(meta.totalSupply);
    if (total === 0n) return { alerts: [], next: state };
    const top10 = data.holders.slice(0, 10).reduce((s, h) => s + Number((BigInt(h.balance) * 1_000_000n) / total) / 10_000, 0);
    if (state.refTop10 == null) return { alerts: [], next: { ...state, refTop10: top10 } };
    const delta = top10 - state.refTop10;
    if (Math.abs(delta) < p.top10ChangePct) return { alerts: [], next: state };
    return {
      next: { ...state, refTop10: top10 },
      alerts: [
        {
          dedupeKey: `holders:${Math.floor(Date.now() / 60_000)}`,
          title: `Top-10 holder share ${delta > 0 ? "rose" : "fell"} ${Math.abs(delta).toFixed(2)} pts`,
          body: `Top 10 holders now own ${top10.toFixed(2)}% of supply (was ${state.refTop10.toFixed(2)}%).`,
          payload: { previous: state.refTop10, current: top10 },
        },
      ],
    };
  }
}
