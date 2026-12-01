import type { Metadata } from "next";
import { PriceChart } from "@/components/trade/price-chart";
import { OrderForm } from "@/components/trade/order-form";
import { MyOrders } from "@/components/trade/my-orders";
import { BalancesPanel } from "@/components/trade/balances";
import { MarketInfo } from "@/components/trade/market-info";
import { PairBar } from "./pair-bar";

export const metadata: Metadata = { title: "Terminal" };

export default function TradePage() {
  return (
    <div className="mx-auto max-w-[1480px] px-3 py-4 sm:px-6">
      <PairBar />
      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[280px_minmax(0,1fr)_360px]">
        <div className="order-3 space-y-3 xl:order-1">
          <MarketInfo />
          <BalancesPanel />
        </div>
        <div className="order-1 min-w-0 space-y-3 xl:order-2">
          <PriceChart />
          <MyOrders title="My orders" />
        </div>
        <div className="order-2 xl:order-3">
          <OrderForm className="lg:sticky lg:top-[72px]" />
        </div>
      </div>
    </div>
  );
}
