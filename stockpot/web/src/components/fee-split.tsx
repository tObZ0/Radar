"use client";

import { useFees } from "@/lib/hooks";

export function FeeSplit() {
  const { feeBps, split } = useFees();
  const parts = [
    { label: "Holders' stockpot", sub: "bought into the token's basket, paid hourly", bps: split.holders, color: "var(--color-pot)" },
    { label: "Project treasury", sub: "funds the product", bps: split.treasury, color: "var(--color-gold)" },
    { label: "$POT stockpot", sub: "platform holders' basket", bps: split.platform, color: "#7cc4a4" },
    { label: "Protocol", sub: "operations and keeper gas", bps: split.protocol, color: "var(--color-ink)" },
  ];
  return (
    <div className="rounded-2xl border border-line bg-card p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-bold">Where the {feeBps / 100}% trading fee goes</h3>
        <span className="font-mono text-xs text-muted">read from the launchpad contract when deployed</span>
      </div>
      <div className="mt-4 flex h-4 overflow-hidden rounded-full">
        {parts.map((p) => (
          <div key={p.label} style={{ width: `${p.bps / 100}%`, background: p.color }} />
        ))}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-4">
        {parts.map((p) => (
          <div key={p.label} className="flex gap-2.5">
            <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
            <div>
              <div className="text-sm font-semibold">
                {p.label} <span className="font-mono text-muted">{p.bps / 100}%</span>
              </div>
              <div className="text-xs text-muted">{p.sub}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
