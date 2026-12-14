/**
 * Runelens identity: the mark (an open ring (the lens) with a glint and the
 * Raidho rune ᚱ, "journey"), the wordmark, and hand-drawn Elder Futhark glyphs
 * used for feature icons and quiet background patterns. Glyphs are drawn as
 * strokes so they render identically everywhere (no runic font needed).
 */
import { cn } from "@/lib/cn";

export function Mark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d="M28.216 11.554A13 13 0 1 1 20.446 3.784" stroke="var(--color-accent)" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="25.19" cy="6.81" r="1.9" fill="var(--color-accent)" />
      <path d="M12.5 9v14M12.5 9l7 3.5-7 3.5 7.5 7" stroke="var(--color-ink)" strokeWidth="2.1" strokeLinecap="square" strokeLinejoin="miter" />
    </svg>
  );
}

export function Wordmark({ className, size = "md" }: { className?: string; size?: "sm" | "md" | "lg" }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <Mark className={size === "lg" ? "size-9" : size === "sm" ? "size-5" : "size-6"} />
      <span className={cn("font-semibold tracking-[-0.02em] text-ink", size === "lg" ? "text-2xl" : size === "sm" ? "text-sm" : "text-[15px]")}>Runelens</span>
    </span>
  );
}

/** Elder Futhark glyphs, drawn on a 10×16 grid. */
export const GLYPHS = {
  fehu: { rune: "ᚠ", meaning: "wealth", d: "M3 0v16M3 3.5L8.5 0M3 8.5L8.5 5" },
  uruz: { rune: "ᚢ", meaning: "strength", d: "M2 16V0l6 5v11" },
  thurisaz: { rune: "ᚦ", meaning: "thorn", d: "M3 0v16M3 4l5 4-5 4" },
  ansuz: { rune: "ᚨ", meaning: "message, wisdom", d: "M3 0v16M3 0l5.5 4M3 5l5.5 4" },
  raidho: { rune: "ᚱ", meaning: "journey", d: "M3 0v16M3 0l5.5 3.5L3 7l6 9" },
  kenaz: { rune: "ᚲ", meaning: "torch, making", d: "M7.5 2L2.5 8l5 6" },
  gebo: { rune: "ᚷ", meaning: "gift, exchange", d: "M1.5 2l7 12M8.5 2l-7 12" },
  wunjo: { rune: "ᚹ", meaning: "joy", d: "M3 0v16M3 0l5.5 3.5L3 7" },
  hagalaz: { rune: "ᚺ", meaning: "hail", d: "M2 0v16M8 0v16M2 5l6 6" },
  naudiz: { rune: "ᚾ", meaning: "need", d: "M5 0v16M2 5l6 5" },
  isa: { rune: "ᛁ", meaning: "ice, stillness", d: "M5 0v16" },
  algiz: { rune: "ᛉ", meaning: "protection", d: "M5 16V0M5 7L1 1M5 7l4-6" },
  sowilo: { rune: "ᛊ", meaning: "sun, victory", d: "M7.5 0L2 6l6 4-5.5 6" },
  tiwaz: { rune: "ᛏ", meaning: "guidance", d: "M5 0v16M1 5l4-5 4 5" },
  berkano: { rune: "ᛒ", meaning: "growth", d: "M2.5 0v16M2.5 0l5 4-5 4 5 4-5 4" },
  ehwaz: { rune: "ᛖ", meaning: "movement", d: "M2 16V0l3 5 3-5v16" },
  mannaz: { rune: "ᛗ", meaning: "people", d: "M2 16V0l6 6M8 16V0L2 6" },
  laguz: { rune: "ᛚ", meaning: "flow", d: "M3 16V0l5.5 5" },
  dagaz: { rune: "ᛞ", meaning: "daybreak", d: "M1 1v14l8-14v14z" },
  othala: { rune: "ᛟ", meaning: "heritage, home", d: "M5 1l4 5-4 5-4-5zM1.8 11L0.5 16M8.2 11l1.3 5" },
} as const;
export type GlyphName = keyof typeof GLYPHS;

export function Glyph({ name, className, strokeWidth = 1.6 }: { name: GlyphName; className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="-1 -1 12 18" fill="none" className={className} aria-hidden>
      <path d={GLYPHS[name].d} stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="square" strokeLinejoin="miter" />
    </svg>
  );
}

/** A row of glyphs separated by the rune spacer "•", used as a section divider. */
export function GlyphRule({ names, className }: { names: GlyphName[]; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3 text-faint", className)} aria-hidden>
      <span className="h-px flex-1 bg-line" />
      {names.map((n, i) => (
        <span key={n} className="flex items-center gap-3">
          {i > 0 && <span className="text-[10px] text-line-strong">•</span>}
          <Glyph name={n} className="h-3.5 w-2.5" strokeWidth={1.4} />
        </span>
      ))}
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

/** Uppercase mono eyebrow with rune-spacer separators: "LIVE•INDEX". */
export function Eyebrow({ children, className }: { children: string; className?: string }) {
  return <div className={cn("font-mono text-[11px] font-medium uppercase tracking-[0.18em] text-accent", className)}>{children.split(" ").join("•")}</div>;
}
