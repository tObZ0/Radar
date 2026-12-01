import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { StatsView } from "./view";

export const metadata: Metadata = { title: "Protocol statistics" };

export default function StatsPage() {
  return (
    <div className="mx-auto max-w-[1180px] px-4 py-10 sm:px-6">
      <PageHeader eyebrow="Protocol statistics" title="On-chain activity">
        Every figure is computed from public settlement and vault events indexed from the chain. Nothing is estimated, and unfilled orders are never counted.
      </PageHeader>
      <StatsView />
    </div>
  );
}
