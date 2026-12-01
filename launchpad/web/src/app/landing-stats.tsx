"use client";
import { useLaunches, usePools } from "@/lib/launches";
import { hype } from "@/lib/format";
import { config } from "@/lib/config";

export function LandingStats() {
  const pools = usePools();
  const launches = useLaunches();
  if (!config.deployment) return null;
  const deposits = pools.data?.reduce((a, p) => a + p.size, 0n);
  const shielded = pools.data?.reduce((a, p) => a + p.balance, 0n);
  const bonded = launches.data?.filter((l) => l.status === 1).reduce((a, l) => a + l.bondAmount, 0n);
  const items = [
    ["Launches", launches.data ? launches.data.length.toString() : "—"],
    ["Pool deposits", deposits !== undefined ? deposits.toString() : "—"],
    ["Shielded balance", hype(shielded, 2)],
    ["Bonds locked", hype(bonded, 2)],
  ];
  return (
    <div className="mt-14 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-4">
      {items.map(([k, v]) => (
        <div key={k} className="bg-ink-900/80 px-5 py-4">
          <div className="text-[12px] text-fg-faint">{k}</div>
          <div className="mt-1 text-[18px] font-semibold tabular-nums text-fg">{v}</div>
        </div>
      ))}
    </div>
  );
}
