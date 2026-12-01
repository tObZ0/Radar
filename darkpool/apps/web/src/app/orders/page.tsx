import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { MyOrders } from "@/components/trade/my-orders";

export const metadata: Metadata = { title: "Order history" };

export default function OrdersPage() {
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6">
      <PageHeader eyebrow="Personal history" title="Orders and executions">
        Your history is encrypted with a key derived from your wallet signature. It is stored locally, with an optional encrypted backup.
        The server cannot read it or link it to your address.
      </PageHeader>
      <div className="space-y-6">
        <MyOrders title="All orders" filter="all" />
      </div>
    </div>
  );
}
