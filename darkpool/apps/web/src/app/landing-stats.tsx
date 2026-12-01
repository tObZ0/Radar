"use client";
import { useStats, useMatcher, TRUST_MODE, useDeployment } from "@/lib/hooks";
import { fmtAmount } from "@/lib/format";

export function LandingStats() {
  const stats = useStats();
  const matcher = useMatcher();
  const { dep } = useDeployment();
  const t = stats.data?.totals;
  const items = [
    { k: "Settled batches", v: t ? t.batches.toLocaleString() : "—" },
    { k: "Volume (WHYPE)", v: t ? fmtAmount(BigInt(t.base_volume.split(".")[0] || "0"), 18, 2) : "—" },
    { k: "OTC settlements", v: t ? String(t.otcSettlements) : "—" },
    { k: "Matcher", v: matcher.data ? TRUST_MODE[matcher.data.mode] : dep ? "—" : "Not deployed" },
  ];
  return (
    <div className="fade-up mt-14 grid max-w-3xl grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-4">
      {items.map((i) => (
        <div key={i.k} className="bg-panel/80 px-4 py-3.5">
          <div className="text-[11px] uppercase tracking-wider text-faint">{i.k}</div>
          <div className="num mt-1 text-[15px] text-fg">{i.v}</div>
        </div>
      ))}
      {stats.isError && <div className="col-span-full bg-panel/80 px-4 py-2 text-xs text-faint">Live statistics unavailable: the indexer API is unreachable. No figures are estimated.</div>}
    </div>
  );
}
