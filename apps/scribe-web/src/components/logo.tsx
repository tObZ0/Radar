/** Scribe mark: a single bronze stroke crossing a ruled line — the act of writing on the ledger. */
export function ScribeMark({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <circle cx="16" cy="16" r="15" fill="none" stroke="currentColor" strokeOpacity=".22" />
      <path d="M7 21.5h18" stroke="currentColor" strokeOpacity=".35" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M11 22c3.2-4.6 6.6-9.4 11.5-13.5" stroke="var(--bronze)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <circle cx="22.6" cy="8.4" r="1.6" fill="var(--bronze)" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5 text-ink">
      <ScribeMark />
      <span className="serif text-[1.45rem] italic leading-none tracking-[-0.01em]">Scribe</span>
    </span>
  );
}
