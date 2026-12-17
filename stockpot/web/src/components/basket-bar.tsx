"use client";

import { useAssets } from "@/lib/hooks";

const PALETTE = ["#0f5c4d", "#e0a526", "#3f4a73", "#b4531a", "#7cc4a4"];

export function BasketBar({ assets, weights, showLegend = true }: { assets: readonly string[]; weights: readonly number[]; showLegend?: boolean }) {
  const { symbolOf } = useAssets();
  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-line">
        {assets.map((a, i) => (
          <div key={a} style={{ width: `${(weights[i] ?? 0) / 100}%`, background: PALETTE[i % PALETTE.length] }} />
        ))}
      </div>
      {showLegend && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {assets.map((a, i) => (
            <span key={a} className="flex items-center gap-1.5 font-mono text-xs">
              <span className="h-2 w-2 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} />
              {symbolOf(a)} <span className="text-muted">{(weights[i] ?? 0) / 100}%</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export { PALETTE };
