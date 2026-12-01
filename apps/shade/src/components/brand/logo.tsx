"use client";

import { useId } from "react";
import { cn } from "@/lib/cn";

/**
 * SHADE mark: an eclipse. A silver disc almost entirely covered by a black one, leaving a
 * thin crescent of light — the payment is there, the path to you is in shadow.
 */
export function LogoMark({ className, title = "SHADE" }: { className?: string; title?: string }) {
  // Unique gradient ids: a duplicate id inside a display:none subtree would blank every copy.
  const uid = useId().replace(/:/g, "");
  const metal = `metal-${uid}`;
  const glow = `glow-${uid}`;
  return (
    <svg viewBox="0 0 40 40" className={cn("size-7", className)} role="img" aria-label={title}>
      <defs>
        <linearGradient id={metal} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.35" stopColor="#c9cbd0" />
          <stop offset="0.6" stopColor="#7d8087" />
          <stop offset="1" stopColor="#e6e6e4" />
        </linearGradient>
        <radialGradient id={glow} cx="0.3" cy="0.75" r="0.7">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.35" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="20" cy="20" r="19" fill={`url(#${glow})`} />
      <circle cx="20" cy="20" r="15" fill={`url(#${metal})`} />
      <circle cx="23.4" cy="17.2" r="14.2" fill="#050506" />
      <circle cx="23.4" cy="17.2" r="14.2" fill="none" stroke="#ffffff" strokeOpacity="0.06" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return <span className={cn("font-sans text-[13px] font-semibold tracking-[0.42em] text-bone", className)}>SHADE</span>;
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <Wordmark />
    </span>
  );
}
