/** Watch-only treasury monitor: balances and transaction history read from the chain. */
import { firstIndexer } from "@scribe/core";
import { Prisma } from "@scribe/db";
import type { Ctx } from "./context";

export async function syncTreasury(ctx: Ctx) {
  const wallets = await ctx.db.treasuryWallet.findMany();
  for (const w of wallets) {
    try {
      const [sum, txs] = await Promise.all([ctx.esplora.address(w.address), ctx.esplora.addressTxs(w.address)]);
      const runes = await firstIndexer(ctx.indexers, (i) => i.addressRunes(w.address));
      await ctx.db.treasuryWallet.update({
        where: { id: w.id },
        data: {
          balanceSats: BigInt(sum.balanceSats),
          balanceAt: new Date(),
          runeBalances: runes.ok ? ({ status: "live", source: runes.source, items: runes.value } as Prisma.InputJsonValue) : ({ status: "unavailable", reason: runes.reason } as Prisma.InputJsonValue),
        },
      });
      for (const t of txs) {
        const direction = t.deltaSats > 0 ? "IN" : t.deltaSats < 0 ? "OUT" : "SELF";
        const linked = await ctx.db.treasuryProposal.findFirst({ where: { executedTxid: t.txid }, select: { id: true, action: true } });
        await ctx.db.treasuryTx.upsert({
          where: { walletId_txid: { walletId: w.id, txid: t.txid } },
          create: {
            walletId: w.id,
            txid: t.txid,
            direction,
            amountSats: BigInt(Math.abs(t.deltaSats)),
            feeSats: t.feeSats === null ? null : BigInt(t.feeSats),
            blockHeight: t.status.blockHeight,
            time: t.status.blockTime ? new Date(t.status.blockTime * 1000) : null,
            confirmed: t.status.confirmed,
            category: linked ? categoryFor(linked.action) : direction === "IN" ? "INCOMING" : direction === "OUT" ? "OUTGOING" : "UNCLASSIFIED",
            proposalId: linked?.id ?? null,
          },
          update: { confirmed: t.status.confirmed, blockHeight: t.status.blockHeight, time: t.status.blockTime ? new Date(t.status.blockTime * 1000) : undefined },
        });
      }
    } catch (e) {
      await ctx.log("warn", "treasury", `Could not sync wallet ${w.label}`, { address: w.address, error: e instanceof Error ? e.message : String(e) });
    }
  }
}

const categoryFor = (action: string) =>
  ({ BUYBACK: "BUYBACK", RUNE_BURN: "BURN", ORDINAL_PURCHASE: "ACQUISITION", HOLDER_REWARD: "REWARD", HASHRATE_RENTAL: "HASHRATE", BTC_TRANSFER: "OUTGOING" })[action] ?? "OUTGOING";
