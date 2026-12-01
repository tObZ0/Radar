"use client";
import { formatEther } from "viem";
import { useLaunches, usePools } from "@/lib/launches";
import { config } from "@/lib/config";
import { CountUp } from "@/components/motion";

export function LandingStats() {
  const pools = usePools();
  const launches = useLaunches();
  const deposits = pools.data?.reduce((a, p) => a + p.size, 0n);
  const shielded = pools.data?.reduce((a, p) => a + p.balance, 0n);
  const bonded = launches.data?.filter((l) => l.status === 1).reduce((a, l) => a + l.bondAmount, 0n);
  const hypeFmt = (n: number) => `${n.toLocaleString(undefined, { maximumFractionDigits: 1 })} HYPE`;
  const items: [string, number | undefined, ((n: number) => string) | undefined][] = [
    ["Launches", launches.data?.length, undefined],
    ["Pool deposits", deposits !== undefined ? Number(deposits) : undefined, undefined],
    ["Shielded balance", shielded !== undefined ? Number(formatEther(shielded)) : undefined, hypeFmt],
    ["Bonds locked", bonded !== undefined ? Number(formatEther(bonded)) : undefined, hypeFmt],
  ];
  return (
    <div className="mt-16 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line backdrop-blur sm:grid-cols-4">
      {items.map(([k, v, f]) => (
        <div key={k} className="bg-ink-900/75 px-5 py-4">
          <div className="text-[12px] text-fg-faint">{k}</div>
          <div className="mt-1 text-[20px] font-semibold tabular-nums text-fg">
            {!config.deployment ? <span className="text-fg-faint">Not deployed</span> : v === undefined ? "—" : <CountUp value={v} format={f} />}
          </div>
        </div>
      ))}
    </div>
  );
}
