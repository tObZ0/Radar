"use client";

import { useEffect, useState } from "react";

/**
 * Landing illustration: what a token's pot and its ZEC rounds look like in the product.
 * Clearly labelled as an example; none of these numbers are live data. Per-holder rows are masked on purpose:
 * the product never shows who was paid how much.
 */
const RECEIPTS = ["Shielded payment", "Shielded payment", "Shielded payment"];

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

export function RoundPreview() {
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
            <div className="text-xs text-muted">In the pot</div>
            <div className="mt-1 text-3xl font-semibold tracking-tight">0.4821 ETH</div>
          </div>
          <div className="text-right">
            <div className="text-xs text-muted">Next ZEC round</div>
            <div className="mt-1 text-xl font-semibold tabular-nums">{next}</div>
          </div>
        </div>

        <div className="mt-6">
          <div className="mb-2 flex items-baseline justify-between text-xs">
            <span className="font-medium text-muted">Paid in</span>
            <span className="text-muted">to the top 100 loyal holders</span>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-line px-4 py-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gold text-[10px] font-bold text-ink" aria-hidden>ZEC</span>
            <div className="min-w-0">
              <div className="text-sm font-semibold">ZEC, to shielded addresses</div>
              <div className="text-xs text-muted">recipient and amount stay off the public ledger</div>
            </div>
          </div>
        </div>

        <div className="mt-5 rounded-xl bg-paper p-4">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-medium">Last round · 100 holders paid</span>
            <span className="tabular-nums text-muted">13.07 ZEC total</span>
          </div>
          <ul className="mt-3 space-y-2">
            {RECEIPTS.map((r, i) => (
              <li key={i} className="flex items-center justify-between gap-3 text-xs">
                <span className="font-mono text-muted">zs1 ••••••••••••</span>
                <span className="flex items-center gap-1.5 text-muted">
                  <span className="h-1.5 w-1.5 rounded-full bg-up" /> {r}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <figcaption className="sr-only">Example of a token&apos;s pot: the ETH it holds, the countdown to the next ZEC round, and last round&apos;s shielded payments.</figcaption>
      </figure>
    </div>
  );
}
