import { z } from "zod";
import { getClient, getNativeUsdPrice, getTokenBalances, getWalletActivity, getWalletOverview, summarizeCounterparties, explorerProviders, measured, unavailable, type Measured, type WalletActivity } from "@radar/core";
import { ok, route } from "@/lib/server/api";
import { cached } from "@/lib/server/cache";
import { addressParam, chainParam } from "@/lib/server/validators";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const params = z.object({ chain: chainParam, address: addressParam });

/**
 * GET /api/wallets/:chain/:address — native balance (RPC), token balances
 * (live balanceOf over tokens seen in history), activity summary (explorer).
 */
export const GET = route<{ chain: string; address: string }>({ rpm: 30 }, async ({ params: p }) => {
  const { chain, address } = params.parse(p);
  const client = getClient(chain);
  const data = await cached(`wallet:${chain.id}:${address}`, 30_000, async () => {
    const [overview, nativeUsd, activityRes] = await Promise.all([
      getWalletOverview(chain, client, address),
      getNativeUsdPrice(chain, client).catch(() => unavailable<number>("Native price lookup failed")),
      getWalletActivity(chain, address).then(
        (a): Measured<WalletActivity> => measured(a, a.provider),
        (e: Error) => unavailable<WalletActivity>(e.message),
      ),
    ]);
    const balances = activityRes.available ? await getTokenBalances(chain, client, address, activityRes.value.transfers) : null;
    let firstTx: Measured<{ hash: string; timestamp: number; exact: boolean }> = unavailable("Requires an explorer provider");
    if (activityRes.available) {
      const prov = explorerProviders(chain).find((x) => x.firstTx);
      const f = prov ? await prov.firstTx!(address).catch(() => null) : null;
      if (f) firstTx = measured({ hash: f.hash, timestamp: f.timestamp, exact: true }, prov!.name);
      else if (!activityRes.value.nextTxCursor && activityRes.value.txs.length) {
        const oldest = activityRes.value.txs.at(-1)!;
        firstTx = measured({ hash: oldest.hash, timestamp: oldest.timestamp, exact: true }, activityRes.value.provider);
      } else if (activityRes.value.txs.length) {
        const oldest = activityRes.value.txs.at(-1)!;
        firstTx = measured({ hash: oldest.hash, timestamp: oldest.timestamp, exact: false }, `${activityRes.value.provider} (oldest in fetched window — actual first tx is earlier)`);
      } else firstTx = unavailable(overview.nonce === 0 ? "No outgoing transactions" : "No transactions returned by explorer");
    }
    const counterparties = activityRes.available ? summarizeCounterparties(address, activityRes.value.txs, activityRes.value.transfers).slice(0, 10) : [];
    const nativeDec = chain.nativeCurrency.decimals;
    const largeNative = activityRes.available
      ? [...activityRes.value.txs].filter((t) => t.value !== "0").sort((a, b) => (BigInt(b.value) > BigInt(a.value) ? 1 : -1)).slice(0, 10).map((t) => ({
          ...t,
          direction: t.from.toLowerCase() === address.toLowerCase() ? "out" : "in",
          amount: Number(BigInt(t.value)) / 10 ** nativeDec,
          usd: nativeUsd.available ? (Number(BigInt(t.value)) / 10 ** nativeDec) * nativeUsd.value : null,
        }))
      : [];
    return {
      chain: { id: chain.id, slug: chain.slug, name: chain.name, symbol: chain.nativeCurrency.symbol },
      overview,
      nativeUsd,
      nativeValueUsd: nativeUsd.available ? measured(overview.nativeFormatted * nativeUsd.value, nativeUsd.source) : unavailable(nativeUsd.reason),
      balances: balances ? measured(balances, "RPC balanceOf over tokens from transfer history") : unavailable(activityRes.available ? "" : activityRes.reason),
      activity: activityRes,
      firstTx,
      counterparties,
      largeNative,
      pnl: unavailable<number>("Wallet PnL requires historical cost basis and prices, which RADAR does not yet index for this wallet."),
    };
  });
  return ok(data);
});

