"use client";
import Link from "next/link";
import { useDeployment, useMatcher } from "@/lib/hooks";

/** Site-wide notice driven by on-chain state: shown while no matcher is registered on the connected deployment. */
export function StatusBanner() {
  const { dep } = useDeployment();
  const matcher = useMatcher();
  if (!dep || !matcher.data || matcher.data.mode !== 0) return null;
  return (
    <div className="border-b border-warn/25 bg-warn-soft">
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-xs text-fg/90 sm:px-6">
        <span className="font-medium text-warn">Trading is not live yet.</span>
        <span className="text-muted">Contracts are deployed on Elysium mainnet. Deposits and withdrawals work; order matching starts once the matcher is registered on-chain.</span>
        <Link href="/docs#limitations" className="text-accent hover:text-accent-strong">Details</Link>
      </div>
    </div>
  );
}
