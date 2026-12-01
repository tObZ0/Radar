/**
 * DARKPOOL mark: a domino mask. Identity concealed; a faint violet glint behind the eyes.
 */
const MASK =
  "M3 13c0-2 2-3.2 4.5-3.2 3.2 0 5.4 1.8 8.5 1.8s5.3-1.8 8.5-1.8C27 9.8 29 11 29 13c0 5.6-3 9.2-6.8 9.2-3 0-4.4-2.8-6.2-2.8s-3.2 2.8-6.2 2.8C6 22.2 3 18.6 3 13Z";

export function LogoMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <path d={MASK} fill="var(--fg)" />
      <g className="mask-eye">
        <ellipse cx="10" cy="15" rx="3.4" ry="2.2" fill="var(--bg)" />
        <ellipse cx="22" cy="15" rx="3.4" ry="2.2" fill="var(--bg)" />
        <circle className="mask-glint" cx="10" cy="15" r="0.95" fill="var(--accent-strong)" />
        <circle className="mask-glint" cx="22" cy="15" r="0.95" fill="var(--accent-strong)" />
      </g>
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark className="size-8" />
      <span className="text-[13px] font-semibold tracking-[0.28em] text-fg">DARKPOOL</span>
    </span>
  );
}
