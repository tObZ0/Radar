"use client";
/**
 * Visualises a Winternitz signature as 67 hash chains.
 * Orange = steps the signer revealed (sig_i = H^d_i(sk_i)).
 * Cyan   = steps a verifier walks to reach the public key (H^(15-d_i)(sig_i) = pk_i).
 * Every column reaching full height is what "the seal verifies" means.
 */
import { LEN, W } from "@/lib/seal";

export function SealVisual({ digits, compact = false, idle = false }: { digits: number[] | null; compact?: boolean; idle?: boolean }) {
  const cols = digits ?? Array.from({ length: LEN }, () => 0);
  const h = compact ? 56 : 112;
  return (
    <div aria-label={digits ? "Seal hash chains" : "Seal not generated"} role="img">
      <div className="flex items-end gap-[2px] sm:gap-[3px]" style={{ height: h }}>
        {cols.map((d, i) => {
          const revealed = digits ? (d + 1) / W : 0;
          const remaining = digits ? (W - 1 - d) / W : 0;
          return (
            <div key={i} className="flex h-full flex-1 flex-col justify-end" title={digits ? `chain ${i}: revealed ${d}, verifier walks ${W - 1 - d}` : undefined}>
              {digits ? (
                <>
                  <div className="chain-bar rounded-t-[2px] bg-q/70" style={{ height: `${remaining * 100}%`, animationDelay: `${300 + i * 8}ms` }} />
                  <div className="chain-bar bg-btc" style={{ height: `${revealed * 100}%`, animationDelay: `${i * 8}ms` }} />
                </>
              ) : (
                <div className={`rounded-[2px] bg-line ${idle ? "pulse-dot" : ""}`} style={{ height: `${8 + ((i * 37) % 24)}%`, animationDelay: `${(i % 9) * 120}ms` }} />
              )}
            </div>
          );
        })}
      </div>
      {!compact && (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-sm bg-btc" /> revealed by signer</span>
          <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-sm bg-q/70" /> walked by verifier</span>
          <span>67 chains · SHA-256 · w=16</span>
        </div>
      )}
    </div>
  );
}
