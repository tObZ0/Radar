import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { PortfolioView } from "./view";

export const metadata: Metadata = { title: "Private portfolio" };

export default function PortfolioPage() {
  return (
    <div className="mx-auto max-w-[1180px] px-4 py-10 sm:px-6">
      <PageHeader eyebrow="Private portfolio" title="Your positions">
        Computed in your browser from on-chain balances and your decrypted history. DARKPOOL never builds or stores a consolidated portfolio for you.
      </PageHeader>
      <PortfolioView />
    </div>
  );
}
