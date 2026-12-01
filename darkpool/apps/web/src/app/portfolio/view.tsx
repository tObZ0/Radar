"use client";
import { useBalances, useTrades } from "@/lib/hooks";
import { useOrders } from "@/lib/orders";
import { fmtAmount, fmtNum, fmtPriceX18 } from "@/lib/format";
import { Panel, PanelHeader, Stat, Notice } from "@/components/ui";
import { ChainGate, UnlockGate } from "@/components/gates";
import { BalancesPanel } from "@/components/trade/balances";
import { MyOrders } from "@/components/trade/my-orders";

export function PortfolioView() {
  return (
    <ChainGate>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <Summary />
          <Panel>
            <PanelHeader title="Trading activity" subtitle="Aggregated locally from your decrypted order history." />
            <UnlockGate compact><Activity /></UnlockGate>
          </Panel>
          <MyOrders title="Executions" filter="filled" />
        </div>
        <BalancesPanel />
      </div>
    </ChainGate>
  );
}

function Summary() {
  const b = useBalances();
  const trades = useTrades();
  const last = trades.data?.trades?.[0];
  const px = last ? Number(BigInt(last.price_x18)) / 1e6 : null;
  const base = (b.vaultBase ?? 0n) + (b.walletBase ?? 0n);
  const quote = (b.vaultQuote ?? 0n) + (b.walletQuote ?? 0n);
  const value = px !== null ? Number(base) / 1e18 * px + Number(quote) / 1e6 : null;
  return (
    <Panel>
      <div className="grid grid-cols-2 gap-6 p-5 sm:grid-cols-4">
        <Stat label="WHYPE (wallet + vault)" value={fmtAmount(base, 18, 4)} />
        <Stat label="USDC (wallet + vault)" value={fmtAmount(quote, 6, 2)} />
        <Stat label="Mark price" value={last ? fmtPriceX18(last.price_x18) : "—"} hint={last ? "Last DARKPOOL clearing price" : "No settlement yet"} />
        <Stat label="Est. value" value={value !== null ? `$${fmtNum(value, 2)}` : "—"} hint={value === null ? "Needs a mark price" : "USDC valued at 1.00"} />
      </div>
    </Panel>
  );
}

function Activity() {
  const { items } = useOrders();
  let boughtBase = 0n, spentQuote = 0n, soldBase = 0n, gotQuote = 0n, open = 0;
  for (const i of items) {
    const s = i.lastStatus;
    if (!s || ["open", "partially_filled"].includes(s.state)) open++;
    if (!s) continue;
    if (i.side === "buy") { boughtBase += BigInt(s.received); spentQuote += BigInt(s.sold); }
    else { soldBase += BigInt(s.sold); gotQuote += BigInt(s.received); }
  }
  const avgBuy = boughtBase > 0n ? Number(spentQuote) / 1e6 / (Number(boughtBase) / 1e18) : null;
  const avgSell = soldBase > 0n ? Number(gotQuote) / 1e6 / (Number(soldBase) / 1e18) : null;
  return (
    <div className="space-y-4 p-5">
      <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
        <Stat label="Bought" value={`${fmtAmount(boughtBase, 18, 4)}`} hint={avgBuy ? `avg ${fmtNum(avgBuy, 4)}` : undefined} />
        <Stat label="Sold" value={`${fmtAmount(soldBase, 18, 4)}`} hint={avgSell ? `avg ${fmtNum(avgSell, 4)}` : undefined} />
        <Stat label="Open orders" value={open} />
        <Stat label="Orders placed" value={items.length} />
      </div>
      <Notice>Figures cover orders placed from this wallet that are in your encrypted history. Fees are already netted in received amounts.</Notice>
    </div>
  );
}
