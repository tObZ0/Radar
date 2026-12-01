import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { OtcDesk } from "./desk";

export const metadata: Metadata = { title: "Private OTC" };

export default function OtcPage() {
  return (
    <div className="mx-auto max-w-[1180px] px-4 py-10 sm:px-6">
      <PageHeader eyebrow="Private OTC" title="Negotiate bilaterally, settle atomically">
        Open an end-to-end encrypted room and share the invite link privately. Agree terms, then each side signs an order that names the other as the only valid counterparty.
        Either of you submits both orders to the settlement contract. The matcher is never involved.
      </PageHeader>
      <OtcDesk />
    </div>
  );
}
