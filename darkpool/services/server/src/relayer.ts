/**
 * Relayer: submits matcher-signed batches. It cannot alter a batch (the matcher signature covers every
 * fill) and holds no user funds. It only pays gas. Anyone can resubmit a signed batch, so a faulty relayer
 * affects liveness only.
 */
import { BaseError, ContractFunctionRevertedError, type Hex, type PrivateKeyAccount, type PublicClient } from "viem";
import { settlementAbi } from "@darkpool/chain";
import type { Db } from "./db";
import type { BaseConfig } from "./config";
import { walletClient } from "./chain";
import { jsonBig, log } from "./log";

const L = log("relayer");

interface Row {
  market_id: string;
  batch_id: string;
  payload: string;
  matcher_sig: Hex;
  deadline: string;
}

export function decodeBatch(payload: string) {
  const p = JSON.parse(payload);
  return {
    marketId: p.marketId as Hex,
    batchId: BigInt(p.batchId),
    priceX18: BigInt(p.priceX18),
    deadline: BigInt(p.deadline),
    fills: (p.fills as any[]).map((f) => ({
      order: {
        maker: f.order.maker, sellToken: f.order.sellToken, buyToken: f.order.buyToken,
        sellAmount: BigInt(f.order.sellAmount), minBuyAmount: BigInt(f.order.minBuyAmount), maxBuyAmount: BigInt(f.order.maxBuyAmount), minFillSell: BigInt(f.order.minFillSell),
        maxFillPerBatch: BigInt(f.order.maxFillPerBatch), minFillInterval: Number(f.order.minFillInterval),
        validAfter: BigInt(f.order.validAfter), expiry: BigInt(f.order.expiry), epoch: BigInt(f.order.epoch),
        counterparty: f.order.counterparty, salt: f.order.salt,
      },
      signature: f.signature as Hex,
      sellFilled: BigInt(f.sellFilled),
      buyFilled: BigInt(f.buyFilled),
    })),
  };
}

export function revertInfo(err: unknown): { name: string; args: unknown[]; message: string } {
  if (err instanceof BaseError) {
    const r = err.walk((e) => e instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    if (r?.data) return { name: r.data.errorName, args: (r.data.args ?? []) as unknown[], message: err.shortMessage };
    return { name: "Unknown", args: [], message: err.shortMessage };
  }
  return { name: "Unknown", args: [], message: String(err) };
}

export class Relayer {
  constructor(private db: Db, private client: PublicClient, private cfg: BaseConfig, private account: PrivateKeyAccount) {}

  private async mark(r: Row, status: string, extra: { tx?: Hex; block?: bigint; error?: string; name?: string; args?: unknown[] } = {}) {
    await this.db.query(
      `UPDATE batches SET status=$3, tx_hash=COALESCE($4, tx_hash), block_number=COALESCE($5, block_number), error=$6, error_name=$7, error_args=$8, updated_at=now()
       WHERE market_id=$1 AND batch_id=$2`,
      [r.market_id, r.batch_id, status, extra.tx ?? null, extra.block?.toString() ?? null, extra.error ?? null, extra.name ?? null, extra.args ? jsonBig(extra.args) : null],
    );
  }

  async tick() {
    const { rows } = await this.db.query<Row>(
      "SELECT market_id, batch_id::text, payload, matcher_sig, deadline::text FROM batches WHERE status='signed' ORDER BY created_at LIMIT 5",
    );
    const wallet = walletClient(this.cfg, this.account);
    for (const r of rows) {
      if (BigInt(Math.floor(Date.now() / 1000)) > BigInt(r.deadline)) {
        await this.mark(r, "failed", { error: "deadline passed before submission", name: "BatchExpired" });
        continue;
      }
      const batch = decodeBatch(r.payload);
      try {
        const sim = await this.client.simulateContract({
          address: this.cfg.deployment.settlement, abi: settlementAbi, functionName: "settleBatch",
          args: [batch, r.matcher_sig], account: this.account,
        });
        await this.mark(r, "submitted");
        const tx = await wallet.writeContract(sim.request);
        await this.mark(r, "submitted", { tx });
        const receipt = await this.client.waitForTransactionReceipt({ hash: tx, timeout: 60_000 });
        if (receipt.status === "success") {
          await this.mark(r, "confirmed", { tx, block: receipt.blockNumber });
          L.info("batch settled", { batchId: r.batch_id, tx, gasUsed: receipt.gasUsed });
        } else {
          await this.mark(r, "failed", { tx, error: "transaction reverted", name: "Reverted" });
        }
      } catch (err) {
        const info = revertInfo(err);
        await this.mark(r, "failed", { error: info.message, name: info.name, args: info.args });
        L.warn("batch rejected", { batchId: r.batch_id, error: info.name });
      }
    }
  }

  async run(signal?: AbortSignal, everyMs = 250) {
    L.info("relayer started", { address: this.account.address });
    while (!signal?.aborted) {
      try {
        await this.tick();
      } catch (err) {
        L.error("tick failed", { err: String(err) });
      }
      await new Promise((r) => setTimeout(r, everyMs));
    }
  }
}
