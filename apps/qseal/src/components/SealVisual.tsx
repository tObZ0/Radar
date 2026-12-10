"use client";
/**
 * Visualises a Winternitz signature as 67 hash chains, animated in the order the work happens:
 *   1. keygen  — every chain is hashed 15 times to its public tip (cyan bars fill to the top)
 *   2. signing — the signer reveals each chain at depth d_i (orange rises to that depth)
 * Final picture: orange = revealed by signer, cyan above it = what a verifier walks.
 */
import { LEN, W } from "@/lib/seal";

export function SealVisual({
  digits, compact = false, idle = false, slow = false,
}: { digits: number[] | null; compact?: boolean; idle?: boolean; slow?: boolean }) {
  const cols = digits ?? Array.from({ length: LEN }, () => 0);
  const h = compact ? 56 : 112;
  const stagger = slow ? 14 : 7; // ms between columns
  const signAt = slow ? 1100 : 550; // when phase 2 starts
  return (
    <div aria-label={digits ? "Seal hash chains" : "Seal not generated"} role="img">
      <div className="flex items-end gap-[2px] sm:gap-[3px]" style={{ height: h }}>
        {cols.map((d, i) => (
          <div
            key={i}
            className="relative h-full flex-1"
            title={digits ? `chain ${i}${i >= 64 ? " (checksum)" : ""}: revealed ${d}, verifier walks ${W - 1 - d}` : undefined}
          >
            {digits ? (
              <>
                <div className="chain-bar absolute inset-x-0 bottom-0 top-0 rounded-t-[2px] bg-q/60" style={{ animationDelay: `${i * stagger}ms` }} />
                <div
                  className={`chain-bar absolute inset-x-0 bottom-0 ${i >= 64 ? "bg-[#ffc278]" : "bg-btc"}`}
                  style={{ height: `${((d + 1) / W) * 100}%`, animationDelay: `${signAt + i * stagger}ms` }}
                />
              </>
            ) : (
              <div
                className={`absolute inset-x-0 bottom-0 rounded-[2px] bg-line ${idle ? "pulse-dot" : ""}`}
                style={{ height: `${8 + ((i * 37) % 24)}%`, animationDelay: `${(i % 9) * 120}ms` }}
              />
            )}
          </div>
        ))}
      </div>
      {!compact && (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-sm bg-btc" /> revealed by signer</span>
          <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-sm bg-q/60" /> walked by verifier</span>
          <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-sm bg-[#ffc278]" /> checksum</span>
          <span>67 chains · SHA-256 · w=16</span>
        </div>
      )}
    </div>
  );
}
