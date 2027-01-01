/** A hexagonal Q: an open ring (protection) with a solid core (the key) whose tail passes through the gap. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <path d="M50.2 48.5 55.4 45.5V18.5L32 5 8.6 18.5v27L32 59l5.2-3" stroke="var(--color-violet, #7447ff)" strokeWidth="6.5" strokeLinejoin="round" strokeLinecap="butt" />
      <path d="m37 40.7 11 19" stroke="#a6e4ff" strokeWidth="6.5" />
      <path d="m32 22.5 8.2 4.75v9.5L32 41.5l-8.2-4.75v-9.5z" fill="#a6e4ff" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex w-fit items-center gap-2.5">
      <LogoMark className="size-7" />
      <span className="text-[17px] font-bold tracking-[0.16em]">QRYPT</span>
    </span>
  );
}
