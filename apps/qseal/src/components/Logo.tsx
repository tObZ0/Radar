/** Wordmark: a hash-chain glyph (three stacked links) in Bitcoin orange fading to quantum cyan. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden>
        <defs>
          <linearGradient id="qg" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#F7931A" />
            <stop offset="1" stopColor="#3BE3F0" />
          </linearGradient>
        </defs>
        <rect x="3" y="3" width="26" height="26" rx="7" fill="none" stroke="url(#qg)" strokeWidth="2" />
        <rect x="9" y="19" width="4" height="5" rx="1" fill="#F7931A" />
        <rect x="14" y="14" width="4" height="10" rx="1" fill="#F8B15B" />
        <rect x="19" y="8" width="4" height="16" rx="1" fill="#3BE3F0" />
      </svg>
      <span className="font-semibold tracking-tight">Qseal</span>
    </span>
  );
}
