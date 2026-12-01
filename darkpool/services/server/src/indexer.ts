/**
 * Indexer: copies public DARKPOOL events into Postgres for statistics, trade prints and history views.
 * Only public on-chain data is stored.
 */
import { parseEventLogs, type PublicClient } from "viem";
import { settlementAbi, vaultAbi } from "@darkpool/chain";
import type { Db } from "./db";
import type { BaseConfig } from "./config";
import { log } from "./log";

const L = log("indexer");

export class Indexer {
  private blockTimes = new Map<bigint, Date>();
  constructor(private db: Db, private client: PublicClient, private cfg: BaseConfig, private chunk = 2_000n) {}

  private async blockTime(n: bigint): Promise<Date> {
    const c = this.blockTimes.get(n);
    if (c) return c;
    const b = await this.client.getBlock({ blockNumber: n });
    const d = new Date(Number(b.timestamp) * 1000);
    this.blockTimes.set(n, d);
    if (this.blockTimes.size > 5_000) this.blockTimes.clear();
    return d;
  }

  async tick(): Promise<number> {
    const chainId = this.cfg.deployment.chainId;
    const cp = await this.db.query<{ last_block: string }>("SELECT last_block::text FROM indexer_checkpoint WHERE chain_id=$1", [chainId]);
    const from = cp.rows[0] ? BigInt(cp.rows[0].last_block) + 1n : BigInt(this.cfg.deployment.deployedAtBlock);
    // Arbitrum-style single sequencer: reorgs are rare, but stay a few blocks behind head (≈2 s on Elysium).
    const confirmations = this.cfg.deployment.chainId === 31337 ? 0n : 20n;
    const head = (await this.client.getBlockNumber({ cacheTime: 0 })) - confirmations;
    if (from > head) return 0;
    const to = from + this.chunk - 1n < head ? from + this.chunk - 1n : head;

    const logs = await this.client.getLogs({ address: [this.cfg.deployment.settlement, this.cfg.deployment.vault], fromBlock: from, toBlock: to });
    const s = parseEventLogs({ abi: settlementAbi, logs });
    const v = parseEventLogs({ abi: vaultAbi, logs });
    const conn = await this.db.connect();
    try {
      await conn.query("BEGIN");
      for (const e of s) {
        if (e.eventName === "BatchSettled") {
          const a = e.args as { marketId: string; batchId: bigint; priceX18: bigint; baseVolume: bigint; fills: bigint };
          await conn.query(
            `INSERT INTO chain_batches VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING`,
            [chainId, a.marketId, a.batchId.toString(), a.priceX18.toString(), a.baseVolume.toString(), Number(a.fills), e.transactionHash, e.blockNumber.toString(), await this.blockTime(e.blockNumber)],
          );
        } else if (e.eventName === "OrderFilled") {
          const a = e.args as { orderHash: string; sellFilled: bigint; buyFilled: bigint; fee: bigint };
          await conn.query(`INSERT INTO chain_fills VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
            [chainId, e.transactionHash, e.logIndex, a.orderHash, a.sellFilled.toString(), a.buyFilled.toString(), a.fee.toString(), e.blockNumber.toString()]);
        } else if (e.eventName === "OtcSettled") {
          await conn.query(`INSERT INTO chain_otc VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
            [chainId, e.transactionHash, e.logIndex, e.blockNumber.toString(), await this.blockTime(e.blockNumber)]);
        }
      }
      for (const e of v) {
        if (e.eventName === "Deposited" || e.eventName === "Withdrawn") {
          const a = e.args as { token: string; amount: bigint };
          await conn.query(`INSERT INTO chain_vault VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
            [chainId, e.transactionHash, e.logIndex, e.eventName === "Deposited" ? "deposit" : "withdraw", a.token.toLowerCase(), a.amount.toString(), e.blockNumber.toString(), await this.blockTime(e.blockNumber)]);
        }
      }
      await conn.query(
        "INSERT INTO indexer_checkpoint(chain_id, last_block) VALUES ($1,$2) ON CONFLICT (chain_id) DO UPDATE SET last_block=$2",
        [chainId, to.toString()],
      );
      await conn.query("COMMIT");
    } catch (err) {
      await conn.query("ROLLBACK");
      throw err;
    } finally {
      conn.release();
    }
    return Number(to - from + 1n);
  }

  async run(signal?: AbortSignal) {
    L.info("indexer started", { from: this.cfg.deployment.deployedAtBlock });
    while (!signal?.aborted) {
      let n = 0;
      try {
        n = await this.tick();
      } catch (err) {
        L.error("tick failed", { err: String(err) });
      }
      if (n < Number(this.chunk)) await new Promise((r) => setTimeout(r, 1000));
    }
  }
}
