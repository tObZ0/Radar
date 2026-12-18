"use client";

import { useAssets } from "@/lib/hooks";
import { assetName, slotColor, slotInk } from "@/lib/assets";

interface Part {
  symbol: string;
  weightBps: number;
}

function usePartsFromChain(assets: readonly string[], weights: readonly number[]): Part[] {
  const { symbolOf } = useAssets();
  return assets.map((a, i) => ({ symbol: symbolOf(a), weightBps: weights[i] ?? 0 }));
}

const share = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%`;

/**
 * Thin segmented bar: one whole split into parts, 8px, fully rounded ends,
 * 2px surface gaps between parts, legend below in block order.
 */
export function BasketBar({ assets, weights }: { assets: readonly string[]; weights: readonly number[] }) {
  const parts = usePartsFromChain(assets, weights);
  return <ThinBasket parts={parts} />;
}

export function ThinBasket({ parts }: { parts: Part[] }) {
  const label = parts.map((p) => `${p.symbol} ${share(p.weightBps)}`).join(", ");
  return (
    <div>
      <div role="img" aria-label={`Basket: ${label}`} className="flex h-2 gap-[2px] overflow-hidden rounded-full">
        {parts.map((p, i) =>
          p.weightBps > 0 ? (
            <div key={p.symbol + i} title={`${p.symbol} · ${assetName(p.symbol)} · ${share(p.weightBps)}`} style={{ flexGrow: p.weightBps, flexBasis: 0, background: slotColor(i) }} />
          ) : null,
        )}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
        {parts.map((p, i) => (
          <li key={p.symbol + i} className="flex items-center gap-1.5 text-xs">
            <span className="h-2 w-2 rounded-[2px]" style={{ background: slotColor(i) }} aria-hidden />
            <span className="font-medium text-ink">{p.symbol}</span>
            <span className="text-muted">{share(p.weightBps)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Tall segmented bar (28px): each part its own block with 4px corners and its share printed inside
 * when it fits. Followed by a table that names every part, its share and, when the pot is known,
 * the ETH it buys next round. The table is the accessible view of the bar.
 */
export function BasketBreakdown({ parts, potWei }: { parts: Part[]; potWei?: bigint }) {
  const label = parts.map((p) => `${assetName(p.symbol)} ${share(p.weightBps)}`).join(", ");
  return (
    <div>
      <div role="img" aria-label={`Basket: ${label}`} className="flex h-7 gap-[2px]">
        {parts.map((p, i) =>
          p.weightBps > 0 ? (
            <div
              key={p.symbol + i}
              title={`${assetName(p.symbol)} · ${share(p.weightBps)}`}
              className="flex min-w-0 items-center overflow-hidden rounded-[4px] px-2"
              style={{ flexGrow: p.weightBps, flexBasis: 0, background: slotColor(i), color: slotInk(i) }}
            >
              {p.weightBps >= 1200 && <span className="truncate text-xs font-semibold">{share(p.weightBps)}</span>}
            </div>
          ) : null,
        )}
      </div>
      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted">
            <th className="pb-2 font-medium">Asset</th>
            <th className="pb-2 text-right font-medium">Weight</th>
            {potWei !== undefined && <th className="pb-2 text-right font-medium">Next buy</th>}
          </tr>
        </thead>
        <tbody>
          {parts.map((p, i) => (
            <tr key={p.symbol + i} className="border-t border-line">
              <td className="py-2.5">
                <span className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: slotColor(i) }} aria-hidden />
                  <span className="font-semibold">{p.symbol}</span>
                  <span className="truncate text-muted">{assetName(p.symbol) !== p.symbol ? assetName(p.symbol) : ""}</span>
                </span>
              </td>
              <td className="py-2.5 text-right tabular-nums">{share(p.weightBps)}</td>
              {potWei !== undefined && (
                <td className="py-2.5 text-right tabular-nums text-muted">{fmtWeiShare(potWei, p.weightBps)} ETH</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function fmtWeiShare(pot: bigint, bps: number): string {
  const wei = (pot * BigInt(bps)) / 10_000n;
  const eth = Number(wei) / 1e18;
  if (eth === 0) return "0";
  if (eth < 0.0001) return "<0.0001";
  return eth.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

export function BasketBreakdownFromChain({ assets, weights, potWei }: { assets: readonly string[]; weights: readonly number[]; potWei?: bigint }) {
  const parts = usePartsFromChain(assets, weights);
  return <BasketBreakdown parts={parts} potWei={potWei} />;
}
