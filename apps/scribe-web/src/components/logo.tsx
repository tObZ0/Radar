import { GENESIS_GLYPH } from "./genesis-glyph";
/**
 * Scribe mark: the stroke the genesis block writes. Its hash, drawn as one calligraphic line with a
 * broad pen nib, sits on a ruled line with an ink drop where the pen lifts.
 */
export function ScribeMark({ className = "h-6 w-[37px]" }: { className?: string }) {
  return (
    <svg viewBox="12 28 230 146" className={className} aria-hidden>
      <line x1="22" y1="166" x2="218" y2="166" stroke="currentColor" strokeOpacity=".3" strokeWidth="5" strokeLinecap="round" />
      <path d={GENESIS_GLYPH.d} fill="var(--ember)" />
      <circle cx={GENESIS_GLYPH.end[0] + 10} cy={GENESIS_GLYPH.end[1] + 6} r="6" fill="var(--ember-2)" />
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
