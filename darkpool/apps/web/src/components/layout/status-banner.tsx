"use client";
import { useDeployment, useMatcher } from "@/lib/hooks";

/** Site-wide notice driven by on-chain state: shown while no matcher is registered on the connected deployment. */
export function StatusBanner() {
  const { dep } = useDeployment();
  const matcher = useMatcher();
  if (!dep || !matcher.data || matcher.data.mode !== 0) return null;
  return (
    <div className="border-b border-warn/25 bg-warn-soft">
      <div className="mx-auto max-w-[1480px] px-4 py-2 text-center text-xs font-medium text-warn sm:px-6">Trading is not live yet.</div>
    </div>
  );
}
