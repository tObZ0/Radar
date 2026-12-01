import { useId } from "react";

/**
 * DARKPOOL mark: a "D" that is also a pool. The violet line is the surface. What sits below it is filled
 * and hidden (private orders); what rises above is open (transparent settlement).
 */
export function LogoMark({ className = "size-6" }: { className?: string }) {
  const clip = `dp-below-${useId().replace(/:/g, "")}`;
  const d = "M8.5 5.5H15a10.5 10.5 0 0 1 0 21H8.5Z";
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <clipPath id={clip}><rect x="0" y="17" width="32" height="15" /></clipPath>
      </defs>
      <path d={d} fill="var(--accent)" clipPath={`url(#${clip})`} />
      <path d={d} fill="none" stroke="var(--fg)" strokeWidth="1.8" strokeLinejoin="round" />
      <line x1="5" y1="17" x2="28.5" y2="17" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2">
      <LogoMark className="size-7" />
      <span className="text-[13px] font-semibold tracking-[0.28em] text-fg">DARKPOOL</span>
    </span>
  );
}
