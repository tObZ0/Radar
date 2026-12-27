import "server-only";
import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { formatEther } from "viem";
import { progressBps, spotPrice, SUPPLY } from "@/lib/math";
import type { TokenRow, Trx } from "./db";

export const num = (wei: bigint | string) => Number(formatEther(BigInt(wei)));
export const marketState = (t: TokenRow) => ({
  kind: t.kind, target: BigInt(t.target), raised: BigInt(t.raised), sold: BigInt(t.sold), graduated: !!t.graduated, poolQuote: BigInt(t.pool_quote), poolToken: BigInt(t.pool_token),
});

/** Persists changed columns with derived price, market cap and progress, then fires matching alerts. */
export async function saveToken(trx: Trx, t: TokenRow, patch: Partial<TokenRow>, at = Date.now()): Promise<TokenRow> {
  const next = { ...t, ...patch };
  const s = marketState(next);
  // Price is held as a 1e18-scaled integer, then widened once for display and sorting.
  const price = num(spotPrice(s));
  const derived = { price_num: price, mcap_num: price * Number(SUPPLY / 10n ** 18n), progress_bps: next.graduated ? 10_000 : progressBps(next.kind, s.sold) };
  await trx.updateTable("tokens").set({ ...patch, ...derived }).where("address", "=", t.address).execute();
  const saved = { ...next, ...derived };
  await evaluateAlerts(trx, saved, at);
  return saved;
}

async function evaluateAlerts(trx: Trx, t: TokenRow, at: number) {
  const rows = await trx.selectFrom("alerts").selectAll().where("token", "=", t.address).where("status", "=", "active").execute();
  for (const a of rows) {
    const move = a.baseline > 0 ? ((t.price_num - a.baseline) / a.baseline) * 100 : 0;
    const message =
      a.type === "graduation" && t.graduated ? `${t.symbol} graduated. It now trades in its Uniswap V2 pool.`
      : a.type === "progress" && t.progress_bps >= a.threshold * 100 ? `${t.symbol} reached ${(t.progress_bps / 100).toFixed(1)}% sold (your alert: ${a.threshold}%).`
      : a.type === "price_up" && move >= a.threshold ? `${t.symbol} is up ${move.toFixed(1)}% since you set this alert (${a.threshold}%).`
      : a.type === "price_down" && move <= -a.threshold ? `${t.symbol} is down ${Math.abs(move).toFixed(1)}% since you set this alert (${a.threshold}%).`
      : null;
    if (!message) continue;
    const r = await trx.updateTable("alerts").set({ status: "triggered" }).where("id", "=", a.id).where("status", "=", "active").executeTakeFirst();
    if (r.numUpdatedRows === 0n) continue;
    await trx.insertInto("notifications").values({ id: randomUUID(), account: a.account, token: t.address, message, is_read: 0, created_at: at }).execute();
  }
}

export interface TradeInput {
  id: string; token: string; trader: string; side: "buy" | "sell"; phase: "sale" | "pool"; quoteAmount: bigint; tokenAmount: bigint;
  creatorFee?: bigint; platformFee?: bigint; price: number; txHash: string; block?: number; at: number;
}
/** Returns false if this trade was already recorded. */
export async function insertTrade(trx: Trx, x: TradeInput): Promise<boolean> {
  const r = await trx.insertInto("trades").values({
    id: x.id, token: x.token, trader: x.trader.toLowerCase(), side: x.side, phase: x.phase, quote_amount: x.quoteAmount.toString(), token_amount: x.tokenAmount.toString(),
    quote_num: num(x.quoteAmount), token_num: num(x.tokenAmount), creator_fee: (x.creatorFee ?? 0n).toString(), platform_fee: (x.platformFee ?? 0n).toString(),
    price_num: x.price, tx_hash: x.txHash, block: x.block ?? 0, created_at: x.at,
  }).onConflict((c) => c.column("id").doNothing()).executeTakeFirst();
  return (r.numInsertedOrUpdatedRows ?? 0n) > 0n;
}

export const PRECISION = 2n ** 128n;
/** Moves a holder balance, settling dividends first with the same maths as DividendDistributor.sol. */
export async function moveBalance(trx: Trx, t: TokenRow, account: string, delta: bigint) {
  const who = account.toLowerCase();
  const row = await trx.selectFrom("holders").selectAll().where("token", "=", t.address).where("account", "=", who).executeTakeFirst();
  const acc = BigInt(t.acc_per_share);
  const old = BigInt(row?.balance ?? 0);
  const credit = BigInt(row?.credit ?? 0) + (old * (acc - BigInt(row?.checkpoint ?? 0))) / PRECISION;
  const balance = old + delta;
  if (balance < 0n) throw new Error("Balance would go below zero");
  const values = { balance: balance.toString(), balance_num: num(balance), credit: credit.toString(), checkpoint: acc.toString() };
  await trx.insertInto("holders").values({ token: t.address, account: who, ...values }).onConflict((c) => c.columns(["token", "account"]).doUpdateSet(values)).execute();
  return { balance, credit };
}
export const pendingDividends = (t: TokenRow, h: { balance: string; credit: string; checkpoint: string }) =>
  BigInt(h.credit) + (BigInt(h.balance) * (BigInt(t.acc_per_share) - BigInt(h.checkpoint))) / PRECISION;

export const lower = (col: string) => sql<string>`lower(${sql.ref(col)})`;
