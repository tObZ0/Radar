import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { PoolsView } from "./view";

export const metadata: Metadata = { title: "Private liquidity pools" };

export default function PoolsPage() {
  return (
    <div className="mx-auto max-w-[1180px] px-4 py-10 sm:px-6">
      <PageHeader eyebrow="Hidden liquidity" title="Private liquidity pools">
        Each market settles from a shared vault. Liquidity providers rest large two-sided quotes that are never published.
        They fill only against crossing flow, with minimum fill sizes that make probing expensive.
      </PageHeader>
      <PoolsView />
    </div>
  );
}
