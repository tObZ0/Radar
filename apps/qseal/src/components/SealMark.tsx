/**
 * The Qseal mark: a notary-style seal (12 teeth, Bitcoin orange to quantum cyan) with a Q
 * knocked out of it. The Q's tail ends in a block, the hash chain, lit cyan.
 * Drawn on a 32-unit grid; renders crisply from 16px favicons up.
 */
import { useId } from "react";

// Precomputed 12-tooth star: outer radius 15.6, inner 13.6, centred at (16,16), first tooth at 12 o'clock.
export const MARK_TEETH = Array.from({ length: 24 }, (_, i) => {
  const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
  const r = i % 2 ? 13.6 : 15.6;
  return `${(16 + r * Math.cos(a)).toFixed(2)},${(16 + r * Math.sin(a)).toFixed(2)}`;
}).join(" ");

/** Inner SVG content of the mark, for embedding in another SVG. `gid` must be unique per document. */
export function MarkShapes({ gid }: { gid: string }) {
  return (
    <>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F7931A" />
          <stop offset=".6" stopColor="#FFB347" />
          <stop offset="1" stopColor="#3BE3F0" />
        </linearGradient>
      </defs>
      <polygon points={MARK_TEETH} fill={`url(#${gid})`} />
      <circle cx="16" cy="16" r="12.3" fill="none" stroke="#07090c" strokeOpacity=".35" strokeWidth=".5" />
      {/* Q bowl: arc from 70° round to 20°, leaving the gap where the tail exits */}
      <path d="M17.15 20.92A6.3 6.3 0 1 1 20.92 17.15" fill="none" stroke="#07090c" strokeWidth="3.6" strokeLinecap="round" />
      <rect x="18.8" y="18.8" width="5.4" height="5.4" rx="1.1" transform="rotate(45 21.5 21.5)" fill="#07090c" />
      <rect x="20" y="20" width="3" height="3" rx=".55" transform="rotate(45 21.5 21.5)" fill="#3BE3F0" />
    </>
  );
}

export function SealMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  const gid = `qm-${useId().replace(/:/g, "")}`;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
      <MarkShapes gid={gid} />
    </svg>
  );
}
