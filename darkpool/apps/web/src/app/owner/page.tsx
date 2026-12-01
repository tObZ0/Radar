import type { Metadata } from "next";
import { OwnerView } from "./view";

export const metadata: Metadata = { title: "Owner", robots: { index: false } };

export default function OwnerPage() {
  return (
    <div className="mx-auto max-w-[640px] px-4 py-12 sm:px-6">
      <OwnerView />
    </div>
  );
}
