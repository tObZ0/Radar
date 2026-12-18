/** Mark: a pot drawn as a segmented basket, the same three parts the product shows. */
export function PotMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden>
      <rect width="26" height="26" rx="7" fill="var(--color-ink)" />
      <rect x="5" y="9" width="7" height="10" rx="1.5" fill="#16876f" />
      <rect x="13" y="9" width="4.5" height="10" rx="1.5" fill="#d69a12" />
      <rect x="18.5" y="9" width="2.5" height="10" rx="1.25" fill="#3f63b8" />
      <rect x="4" y="6" width="18" height="1.6" rx=".8" fill="#f6f3ec" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <PotMark />
      <span className="text-[17px] font-bold tracking-tight">Stockpot</span>
    </span>
  );
}
