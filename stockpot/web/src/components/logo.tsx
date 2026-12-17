export function PotMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect x="4" y="12" width="24" height="15" rx="6" fill="var(--color-pot)" />
      <rect x="2" y="10" width="28" height="4" rx="2" fill="var(--color-ink)" />
      <circle cx="11" cy="8" r="3.2" fill="var(--color-gold)" />
      <circle cx="18" cy="6.5" r="3.6" fill="#7cc4a4" />
      <circle cx="23.5" cy="8.5" r="2.6" fill="var(--color-gold)" />
      <path d="M9 20h14" stroke="#fff" strokeOpacity=".35" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2">
      <PotMark />
      <span className="text-lg font-extrabold tracking-tight">Stockpot</span>
    </span>
  );
}
