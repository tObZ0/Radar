"use client";

import { EmptyState } from "@/components/ui/states";

/** Replaced in Milestone 7 with signed request / invoice payment. */
export function RequestPayment(_: { encoded: string }) {
  return <EmptyState title="Payment requests are not supported yet" />;
}
