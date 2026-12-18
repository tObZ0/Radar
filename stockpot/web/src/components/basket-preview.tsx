"use client";

import { useEffect, useState } from "react";
import { BasketBreakdown } from "./basket-bar";

/**
 * Hero illustration: what a token's stockpot looks like in the product.
 * Clearly labelled as an example; none of these numbers are live data.
 */
const POT_WEI = 482_100_000_000_000_000n; // 0.4821 ETH
const PARTS = [
  { symbol: "NVDA", weightBps: 4000 },
  { symbol: "TSLA", weightBps: 2500 },
  { symbol: "SPY", weightBps: 2000 },
  { symbol: "ETH", weightBps: 1500 },
];
const RECEIPTS = [
  { holder: "0x7a3c…19f2", items: "0.0124 NVDA · 0.0071 TSLA · 0.0038 SPY" },
  { holder: "0xd41e…08ab", items: "0.0096 NVDA · 0.0055 TSLA · 0.0029 SPY" },
  { holder: "0x2b9f…c6e0", items: "0.0081 NVDA · 0.0046 TSLA · 0.0025 SPY" },
];

function useNextHour() {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setLeft(3600 - (Math.floor(Date.now() / 1000) % 3600));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  if (left === null) return "––:––";
  return `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
}

export function BasketPreview() {
  const next = useNextHour();
  return (
    <div className="relative w-full max-w-[440px]">
      <figure className="relative rounded-2xl border border-line bg-card p-6 shadow-[0_1px_2px_rgba(22,32,27,.04),0_12px_40px_-16px_rgba(22,32,27,.18)]">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-ink text-sm font-bold text-paper" aria-hidden>R</span>
            <div>
              <div className="font-semibold leading-tight">Relay Network</div>
              <div className="text-xs text-muted">$RELAY · Payments</div>
            </div>
          </div>
          <span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-medium text-muted">Example</span>
        </div>

        <div className="mt-6 flex items-end justify-between gap-4 border-t border-line pt-5">
          <div>
            <div className="text-xs text-muted">In the stockpot</div>
            <div className="mt-1 text-3xl font-semibold tracking-tight">0.4821 ETH</div>
          </div>
          <div className="text-right">
            <div className="text-xs text-muted">Next payout</div>
            <div className="mt-1 text-xl font-semibold tabular-nums">{next}</div>
          </div>
        </div>

        <div className="mt-6">
          <div className="mb-3 text-xs font-medium text-muted">Basket</div>
          <BasketBreakdown parts={PARTS} potWei={POT_WEI} />
        </div>

        <div className="mt-5 rounded-xl bg-paper p-4">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-medium">Last round · 100 holders paid</span>
            <span className="text-muted">on-chain</span>
          </div>
          <ul className="mt-3 space-y-2">
            {RECEIPTS.map((r) => (
              <li key={r.holder} className="flex items-center justify-between gap-3 text-xs">
                <span className="font-mono text-muted">{r.holder}</span>
                <span className="truncate tabular-nums">{r.items}</span>
              </li>
            ))}
          </ul>
        </div>
        <figcaption className="sr-only">Example of a token&apos;s stockpot: its basket, the ETH it will spend next round, and the last payouts.</figcaption>
      </figure>
    </div>
  );
}
