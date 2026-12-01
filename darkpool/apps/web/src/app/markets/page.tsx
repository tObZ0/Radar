import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { MarketsTable } from "./table";

export const metadata: Metadata = { title: "Markets" };

export default function MarketsPage() {
  return (
    <div className="mx-auto max-w-[1180px] px-4 py-10 sm:px-6">
      <PageHeader eyebrow="Markets" title="Trading pairs">
        Markets are allowlisted by a timelocked admin, and only for canonical tokens. Elysium has look-alike WHYPE and USDC contracts.
        DARKPOOL never selects a token by its symbol.
      </PageHeader>
      <MarketsTable />
    </div>
  );
}
