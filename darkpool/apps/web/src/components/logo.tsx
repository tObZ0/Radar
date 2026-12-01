export function LogoMark({ className = "size-6" }: { className?: string }) {
  // An eclipse: a lit disc partially covered. Order flow hidden until it settles.
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <circle cx="16" cy="16" r="11" fill="none" stroke="var(--accent)" strokeWidth="1.6" />
      <circle cx="20.5" cy="12.5" r="10" fill="var(--bg)" />
      <circle cx="20.5" cy="12.5" r="10" fill="none" stroke="var(--line-2)" strokeWidth="1" />
      <circle cx="11.2" cy="20.8" r="1.6" fill="var(--accent)" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="text-[13px] font-semibold tracking-[0.28em] text-fg">DARKPOOL</span>
    </span>
  );
}
